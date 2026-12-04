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

function Finding({ f, kind, onAddVariable }) {
  return (
    <div style={{ padding: 'var(--space-2) 0', borderTop: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
        <Badge variant={kind === 'blocking' ? 'danger' : 'warning'}>{kind === 'blocking' ? 'Blocking' : 'Warning'}</Badge>
        <code className="text-xs">{f.rule}</code>
        {f.file && <span className="text-mono text-xs text-muted">{f.file}{f.line ? `:${f.line}` : ''}</span>}
      </div>
      <div className="text-sm">{f.message || (f.package ? `${f.package}@${f.version} has known vulnerabilities` : '')}</div>
      {Array.isArray(f.advisories) && f.advisories.length > 0 && (
        <ul className="text-xs text-muted" style={{ margin: '4px 0 0 var(--space-3)' }}>
          {f.advisories.map((a, i) => (
            <li key={a.id || i}>{a.id} {a.severity ? `(${a.severity})` : ''}{a.fixed ? ` — fixed in ${a.fixed}` : ''}</li>
          ))}
        </ul>
      )}
      {f.rule === 'missing-env-var' && f.name && onAddVariable && (
        <button className="btn btn-outline btn-sm" style={{ marginTop: 4 }} onClick={() => onAddVariable(f.name)}>Add variable {f.name}</button>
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
    if (!deploymentId) return
    setLoading(true)
    api.getPreflight(repoName, deploymentId)
      .then(r => { setReport(r); setError('') })
      .catch(e => { setReport(null); setError(e.status === 404 ? 'No Guard report was saved for this deployment.' : e.message) })
      .finally(() => setLoading(false))
  }, [repoName, deploymentId])

  const dryRun = async () => {
    setRunning(true); setError('')
    try { setReport(await api.runPreflight(repoName)) } catch (e) { setError(e.message) } finally { setRunning(false) }
  }

  const blocking = report?.blocking || []
  const warnings = report?.warnings || []
  const deps = report?.dependencies

  return (
    <Card title="Pre-flight Guard" actions={can('app.deploy', repoName) ? <button className="btn btn-outline btn-sm" onClick={dryRun} disabled={running}>{running ? 'Scanning…' : 'Scan current source'}</button> : null}>
      {loading ? <LoadingState /> : (
        <>
          {error && <p className="text-muted text-sm">{error}</p>}
          {!report && !error && <p className="text-muted">Run a scan to check for leaked secrets, risky Dockerfile lines, vulnerable dependencies and missing environment variables before you deploy.</p>}
          {report && (
            <>
              <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                <Badge variant={report.passed ? 'success' : 'danger'}>{report.passed ? 'Passed' : 'Blocked'}</Badge>
                {report.mode && <Badge variant="default">mode: {report.mode}</Badge>}
                <span className="text-xs text-muted">{report.scanned_files} files scanned{report.truncated ? ' (stopped at the limit)' : ''}{report.generated_at ? ` · ${formatDate(report.generated_at)}` : ''}</span>
              </div>
              {report.mode === 'warn' && blocking.length > 0 && (
                <p className="text-xs text-muted">Warn mode: these would block the deploy in block mode, but the deploy was allowed.</p>
              )}
              {deps && <p className="text-sm">Dependencies: {deps.checked} checked, {deps.vulnerable} with known vulnerabilities{deps.skipped ? `, ${deps.skipped} skipped` : ''}.</p>}
              {report.env_drift && Array.isArray(report.env_drift.missing) && report.env_drift.missing.length > 0 && (
                <p className="text-sm">Environment: {report.env_drift.missing.length} variable(s) the code reads are not set.</p>
              )}
              {blocking.length === 0 && warnings.length === 0 && <p className="text-muted text-sm">Nothing found.</p>}
              {blocking.map((f, i) => <Finding key={`b${i}`} f={f} kind="blocking" onAddVariable={onAddVariable} />)}
              {warnings.map((f, i) => <Finding key={`w${i}`} f={f} kind="warning" onAddVariable={onAddVariable} />)}
              <AiReviewCard review={report.ai_review} />
            </>
          )}
        </>
      )}
    </Card>
  )
}
