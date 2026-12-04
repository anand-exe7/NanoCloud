// Pre-flight Guard report. With `deploymentId` it shows the report saved for that deployment
// (GET /apps/:repo/preflight/:id); the button runs a dry-run on the current source (POST /apps/:repo/preflight).
// Report: { passed, mode, blocking[], warnings[], scanned_files, truncated, generated_at, dependencies?, env_drift?, ai_review? }
// Finding: { rule, file, line, message, name?, package?, version?, severity?, advisories?[] }
import { useState, useEffect } from 'react'
import { ScanSearch, ShieldCheck, Plus } from 'lucide-react'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/shell/parts'
import AiReviewCard from './AiReviewCard'
import api from '@/lib/api'
import { useAuth } from '@/lib/AuthContext'
import { formatDate } from '@/lib/utils'

function Finding({ f, kind, onAddVariable }) {
  return (
    <li className="grid gap-1.5 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={kind === 'blocking' ? 'danger' : 'warning'}>{kind === 'blocking' ? 'blocking' : 'warning'}</Badge>
        <code className="font-mono text-xs">{f.rule}</code>
        {f.file && <span className="font-mono text-xs text-muted-foreground">{f.file}{f.line ? `:${f.line}` : ''}</span>}
      </div>
      <p className="text-sm">{f.message || (f.package ? `${f.package}@${f.version} has known vulnerabilities` : '')}</p>
      {Array.isArray(f.advisories) && f.advisories.length > 0 && (
        <ul className="ml-4 list-disc text-xs text-muted-foreground">
          {f.advisories.map((a, i) => <li key={a.id || i}>{a.id} {a.severity ? `(${a.severity})` : ''}{a.fixed ? `, fixed in ${a.fixed}` : ''}</li>)}
        </ul>
      )}
      {f.rule === 'missing-env-var' && f.name && onAddVariable && (
        <div><Button variant="outline" size="sm" onClick={() => onAddVariable(f.name)}><Plus /> Add {f.name}</Button></div>
      )}
    </li>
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
      .catch(e => { setReport(null); setError(e.status === 404 ? 'No Guard report was saved for the latest deployment.' : e.message) })
      .finally(() => setLoading(false))
  }, [repoName, deploymentId])

  const dryRun = async () => {
    setRunning(true); setError('')
    try { setReport(await api.runPreflight(repoName)) } catch (e) { setError(e.message) } finally { setRunning(false) }
  }

  const blocking = report?.blocking || []
  const warnings = report?.warnings || []
  const deps = report?.dependencies
  const missingEnv = report?.env_drift?.missing || []

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Pre-flight Guard
            {report && <Badge variant={report.passed ? 'success' : 'danger'}>{report.passed ? 'passed' : 'blocked'}</Badge>}
            {report?.mode && <Badge variant="secondary">{report.mode} mode</Badge>}
          </CardTitle>
          <CardDescription>
            {report
              ? `${report.scanned_files} files scanned${report.truncated ? ' (stopped at the limit)' : ''}${report.generated_at ? ` · ${formatDate(report.generated_at)}` : ''}`
              : 'Checks for leaked secrets, risky Dockerfile lines, vulnerable dependencies and missing variables before a deploy.'}
          </CardDescription>
          {can('app.deploy', repoName) && (
            <CardAction><Button variant="outline" size="sm" onClick={dryRun} disabled={running}><ScanSearch /> {running ? 'Scanning…' : 'Scan current source'}</Button></CardAction>
          )}
        </CardHeader>
        <CardContent className="grid gap-4">
          {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
            <>
              {error && <p className="text-sm text-muted-foreground">{error}</p>}
              {!report && !error && <Empty icon={ScanSearch} title="No report yet">Run a scan to check the current source.</Empty>}
              {report && (
                <>
                  {(deps || missingEnv.length > 0) && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {deps && (
                        <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                          <div className="text-muted-foreground">Dependencies</div>
                          <div><strong>{deps.checked}</strong> checked, <strong className={deps.vulnerable ? 'text-destructive' : ''}>{deps.vulnerable}</strong> vulnerable{deps.skipped ? `, ${deps.skipped} skipped` : ''}</div>
                        </div>
                      )}
                      {missingEnv.length > 0 && (
                        <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                          <div className="text-muted-foreground">Environment</div>
                          <div><strong className="text-warning">{missingEnv.length}</strong> variable(s) the code reads are not set</div>
                        </div>
                      )}
                    </div>
                  )}
                  {report.mode === 'warn' && blocking.length > 0 && (
                    <p className="text-xs text-muted-foreground">Warn mode: these would block the deploy in block mode, but it was allowed.</p>
                  )}
                  {blocking.length === 0 && warnings.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-lg bg-success-soft px-4 py-3 text-sm text-success"><ShieldCheck className="size-4" /> Nothing found.</div>
                  ) : (
                    <ul className="divide-y">
                      {blocking.map((f, i) => <Finding key={`b${i}`} f={f} kind="blocking" onAddVariable={onAddVariable} />)}
                      {warnings.map((f, i) => <Finding key={`w${i}`} f={f} kind="warning" onAddVariable={onAddVariable} />)}
                    </ul>
                  )}
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>
      {report?.ai_review && <AiReviewCard review={report.ai_review} />}
    </div>
  )
}
