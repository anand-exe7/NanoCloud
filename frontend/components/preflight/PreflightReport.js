// Pre-flight Guard report. With `deploymentId` it shows the report saved for that deployment
// (GET /apps/:repo/preflight/:id); the button runs a dry-run on the current source (POST /apps/:repo/preflight).
// Report: { passed, mode, blocking[], warnings[], scanned_files, truncated, generated_at, dependencies?, env_drift?, ai_review? }
// Finding: { rule, file, line, message, name?, package?, version?, severity?, advisories?[] }
import { useState, useEffect } from 'react'
import { Card, Badge, LoadingState } from '../ui'
import AiReviewCard from './AiReviewCard'
import api from '../../lib/api'
import { useAuth } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const DOCKERFILE_RULES = new Set([
  'no-dockerfile', 'root-user', 'pipe-to-shell', 'remote-add',
  'insecure-download', 'copy-env-file', 'chmod-777', 'unpinned-base-image',
])

function CheckTile({ label, status, detail }) {
  const variant = status === 'blocked' ? 'danger' : status === 'warn' ? 'warning' : status === 'off' ? 'default' : 'success'
  const text = status === 'blocked' ? 'Blocked' : status === 'warn' ? 'Warning' : status === 'off' ? 'Not enabled' : 'Clean'
  return (
    <div style={{ padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 8, display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong className="text-xs">{label}</strong>
        <Badge variant={variant}>{text}</Badge>
      </div>
      <div className="text-xs text-muted">{detail}</div>
    </div>
  )
}

function Finding({ f, kind, onAddVariable }) {
  return (
    <div style={{ padding: 'var(--space-2) 0', borderTop: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
        <Badge variant={kind === 'blocking' ? 'danger' : 'warning'}>{kind === 'blocking' ? 'Blocking' : 'Warning'}</Badge>
        <code className="text-xs">{f.rule}</code>
        {f.file && <span className="text-mono text-xs text-muted">{f.file}{f.line ? `:${f.line}` : ''}</span>}
      </div>
      <div className="text-sm" style={{ marginTop: 4 }}>{f.message || (f.package ? `${f.package}@${f.version} has known vulnerabilities` : '')}</div>
      {Array.isArray(f.advisories) && f.advisories.length > 0 && (
        <ul className="text-xs text-muted" style={{ margin: '4px 0 0 var(--space-3)' }}>
          {f.advisories.map((a, i) => (
            <li key={a.id || i}>{a.id} {a.severity ? `(${a.severity})` : ''}{a.fixed ? ` — fixed in ${a.fixed}` : ''}</li>
          ))}
        </ul>
      )}
      {f.rule === 'missing-env-var' && f.name && onAddVariable && (
        <button className="btn btn-outline btn-sm" style={{ marginTop: 6 }} onClick={() => onAddVariable(f.name)}>Add variable {f.name}</button>
      )}
    </div>
  )
}

export default function PreflightReport({ repoName, deploymentId, onAddVariable }) {
  const { can } = useAuth() // a new scan needs the "deploy" permission; reading a saved report does not
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(!!deploymentId)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!deploymentId) { setLoading(false); return }
    setLoading(true)
    api.getPreflight(repoName, deploymentId)
      .then(r => { setReport(r); setError('') })
      .catch(e => { setReport(null); setError(e.status === 404 ? '' : e.message) })
      .finally(() => setLoading(false))
  }, [repoName, deploymentId])

  const dryRun = async () => {
    setRunning(true); setError('')
    try { setReport(await api.runPreflight(repoName)) } catch (e) { setError(e.message) } finally { setRunning(false) }
  }

  const blocking = report?.blocking || []
  const warnings = report?.warnings || []
  const all = [...blocking.map(f => ({ ...f, _kind: 'blocking' })), ...warnings.map(f => ({ ...f, _kind: 'warning' }))]

  const secretHits = all.filter(f => !DOCKERFILE_RULES.has(f.rule) && f.rule !== 'missing-env-var' && !String(f.rule || '').startsWith('cve'))
  const dockerHits = all.filter(f => DOCKERFILE_RULES.has(f.rule))
  const deps = report?.dependencies
  const drift = report?.env_drift

  const statusOf = (hits) => hits.some(h => h._kind === 'blocking') ? 'blocked' : hits.length > 0 ? 'warn' : 'clean'

  return (
    <Card title="Pre-flight Guard" actions={can('app.deploy', repoName) ? <button className="btn btn-primary btn-sm" onClick={dryRun} disabled={running}>{running ? 'Scanning…' : 'Scan current source'}</button> : null}>
      {loading ? <LoadingState /> : (
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          {error && <p className="text-sm" style={{ color: 'var(--red, #ef4444)', margin: 0 }}>{error}</p>}

          {!report && (
            <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
              <p className="text-muted text-sm" style={{ margin: 0 }}>
                No saved Pre-flight report for this deployment yet. Click <strong>Scan current source</strong> to check your checked-out repo for leaked secrets, Dockerfile risks, vulnerable packages, and missing env vars before deploying.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <CheckTile label="Secret Detection" status="off" detail="AWS, GitHub, Stripe, JWT & private keys" />
                <CheckTile label="Dockerfile Hardening" status="off" detail="USER root, curl|sh, COPY .env, chmod 777" />
                <CheckTile label="Dependency CVEs" status="off" detail="Lockfile scan against OSV (GUARD_CVE=1)" />
                <CheckTile label="Env Drift Check" status="off" detail="Required process.env reads (GUARD_ENV_DRIFT=1)" />
              </div>
            </div>
          )}

          {report && (
            <>
              <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                <Badge variant={report.passed ? 'success' : 'danger'}>{report.passed ? 'Passed' : 'Blocked'}</Badge>
                {report.mode && <Badge variant="default">mode: {report.mode}</Badge>}
                <Badge variant={blocking.length ? 'danger' : 'default'}>{blocking.length} blocking</Badge>
                <Badge variant={warnings.length ? 'warning' : 'default'}>{warnings.length} warnings</Badge>
                <span className="text-xs text-muted">
                  {report.scanned_files} files scanned{report.truncated ? ' (capped)' : ''}{report.generated_at ? ` · ${formatDate(report.generated_at)}` : ''}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <CheckTile
                  label="Secret Detection"
                  status={statusOf(secretHits)}
                  detail={secretHits.length ? `${secretHits.length} potential secret(s) flagged` : 'No leaked keys or tokens found'}
                />
                <CheckTile
                  label="Dockerfile Hardening"
                  status={statusOf(dockerHits)}
                  detail={dockerHits.length ? `${dockerHits.length} Dockerfile issue(s) flagged` : 'Non-root user & safe instructions'}
                />
                <CheckTile
                  label="Dependency CVEs"
                  status={!deps ? 'off' : deps.vulnerable > 0 ? (blocking.some(f => f.advisories) ? 'blocked' : 'warn') : 'clean'}
                  detail={!deps ? 'Set GUARD_CVE=1 to query OSV' : `${deps.checked} packages checked · ${deps.vulnerable} vulnerable`}
                />
                <CheckTile
                  label="Env Drift Check"
                  status={!drift ? 'off' : (drift.missing?.length > 0 ? 'warn' : 'clean')}
                  detail={!drift ? 'Set GUARD_ENV_DRIFT=1 to check reads' : (drift.missing?.length ? `${drift.missing.length} required var(s) unset` : 'All required env vars configured')}
                />
              </div>

              {report.mode === 'warn' && blocking.length > 0 && (
                <p className="text-xs text-muted" style={{ margin: 0 }}>Warn mode: these findings would stop the deploy when <code>GUARD_MODE=block</code> is enabled.</p>
              )}

              {blocking.length === 0 && warnings.length === 0 && (
                <p className="text-sm text-muted" style={{ margin: 0 }}>All enabled pre-flight checks passed with zero findings.</p>
              )}
              {blocking.map((f, i) => <Finding key={`b${i}`} f={f} kind="blocking" onAddVariable={onAddVariable} />)}
              {warnings.map((f, i) => <Finding key={`w${i}`} f={f} kind="warning" onAddVariable={onAddVariable} />)}
              <AiReviewCard review={report.ai_review} />
            </>
          )}
        </div>
      )}
    </Card>
  )
}
