// Flight Recorder: the crash autopsy. Data: GET /autopsies/:id
// { id, deployment_id, repo_name, detected_at, reason, exit_code, oom_killed, drill, log_tail[], metrics,
//   commit: { bad, good, changed_files[], diff_stat }, rolled_back_to, rollback_status, alert_sent,
//   suggestions[], ai_root_cause }
import { useState } from 'react'
import { Card, Badge, MetricsGrid, Terminal } from '../ui'
import FixSuggestions from './FixSuggestions'
import api from '../../lib/api'
import { formatDate } from '../../lib/utils'

const REASON = {
  oom: 'Ran out of memory',
  exit_code: 'Exited unexpectedly',
  restart_loop: 'Kept restarting',
  health_fail: 'Stopped answering health checks',
}
const ROLLBACK = {
  success: { variant: 'success', text: 'Rolled back automatically' },
  failed: { variant: 'danger', text: 'Automatic rollback failed' },
  pending: { variant: 'warning', text: 'Rollback in progress' },
  none: { variant: 'default', text: 'No rollback was possible' },
}

function Step({ title, badge, children, last }) {
  return (
    <div className="timeline-item" style={last ? { paddingBottom: 0 } : undefined}>
      <div className="timeline-marker">{badge}</div>
      <div className="timeline-content">
        <div><strong>{title}</strong></div>
        {children}
      </div>
    </div>
  )
}

export default function AutopsyTimeline({ autopsy, onChange }) {
  const [explaining, setExplaining] = useState(false)
  const [explainError, setExplainError] = useState('')
  if (!autopsy) return null

  const commit = autopsy.commit || {}
  const files = Array.isArray(commit.changed_files) ? commit.changed_files : []
  const metrics = autopsy.metrics || {}
  const logs = Array.isArray(autopsy.log_tail) ? autopsy.log_tail : []
  const rb = ROLLBACK[autopsy.rollback_status] || ROLLBACK.none

  const explain = async () => {
    setExplaining(true); setExplainError('')
    try {
      const res = await api.explainAutopsy(autopsy.id)
      if (onChange) onChange(res && res.id ? res : { ...autopsy, ai_root_cause: res?.ai_root_cause || res?.summary })
    } catch (e) { setExplainError(e.message) } finally { setExplaining(false) }
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
      <MetricsGrid metrics={[
        { label: 'Cause', value: <Badge variant="danger">{REASON[autopsy.reason] || autopsy.reason}</Badge> },
        { label: 'Exit Code', value: autopsy.exit_code != null ? `${autopsy.exit_code}${autopsy.oom_killed ? ' (OOM)' : ''}` : (autopsy.oom_killed ? 'OOM' : '-') },
        { label: 'CPU / Memory', value: `${Math.round(metrics.cpu_percent || 0)}% / ${Math.round(metrics.mem_percent || 0)}%` },
        { label: 'Recovery', value: <Badge variant={rb.variant}>{autopsy.rollback_status}</Badge> },
      ]} />

      <Card title={`${autopsy.repo_name} — incident timeline`} actions={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <code className="text-xs text-muted">{autopsy.id}</code>
          {autopsy.drill && <Badge variant="info">DRILL</Badge>}
        </div>
      }>
        <div className="timeline">
          <Step title={REASON[autopsy.reason] || 'Crash detected'} badge={<Badge variant="danger">Crash</Badge>}>
            <div className="text-xs text-muted">
              {autopsy.detected_at ? formatDate(autopsy.detected_at) : ''}
              {autopsy.deployment_id ? ` · deployment ${autopsy.deployment_id}` : ''}
              {autopsy.exit_code != null ? ` · exit code ${autopsy.exit_code}` : ''}
              {autopsy.oom_killed ? ' · OOM killed (exceeded 512 MB limit)' : ''}
            </div>
          </Step>

          <Step title="What changed" badge={<Badge variant="info">Code</Badge>}>
            {commit.bad ? (
              <div style={{ display: 'grid', gap: 6 }}>
                <div className="text-sm">
                  <code className="text-mono">{String(commit.good || 'previous').slice(0, 7)}</code> → <code className="text-mono">{String(commit.bad).slice(0, 7)}</code>
                  {files.length ? ` · ${files.length} file(s) changed` : ''}
                </div>
                {files.length > 0 && (
                  <div>
                    {files.slice(0, 12).map(f => <div key={f} className="text-mono text-xs text-muted">{f}</div>)}
                    {files.length > 12 && <div className="text-xs text-muted">and {files.length - 12} more</div>}
                  </div>
                )}
                {commit.diff_stat && (
                  <pre className="text-mono text-xs" style={{ margin: 0, padding: 10, borderRadius: 8, background: 'var(--bg-subtle, rgba(255,255,255,0.03))', border: '1px solid var(--border)', overflow: 'auto' }}>{commit.diff_stat}</pre>
                )}
              </div>
            ) : <div className="text-sm text-muted">No git commit diff available for this deployment.</div>}
          </Step>

          <Step title="Recovery" badge={<Badge variant={rb.variant}>Rollback</Badge>}>
            <div className="text-sm">{rb.text}{autopsy.rolled_back_to ? <> to <code className="text-mono">{autopsy.rolled_back_to}</code></> : ''}.</div>
          </Step>

          <Step title="Alert" badge={<Badge variant={autopsy.alert_sent ? 'success' : 'default'}>Alert</Badge>} last>
            <div className="text-sm">{autopsy.alert_sent ? 'Your team was alerted with a link to this autopsy and a 24h rollback link.' : 'No alert was sent (configure Slack or Discord in the Alerts tab to receive crash notifications).'}</div>
          </Step>
        </div>
      </Card>

      <FixSuggestions repoName={autopsy.repo_name} suggestions={autopsy.suggestions} />

      <Card title="Root cause (AI)" actions={!autopsy.ai_root_cause && !autopsy.drill ? <button className="btn btn-outline btn-sm" onClick={explain} disabled={explaining}>{explaining ? 'Asking…' : 'Explain with AI'}</button> : null}>
        {autopsy.ai_root_cause ? (
          <>
            <p className="text-sm" style={{ whiteSpace: 'pre-wrap' }}>{autopsy.ai_root_cause}</p>
            <p className="text-xs text-muted">AI-generated: please verify.</p>
          </>
        ) : (
          <p className="text-muted text-sm" style={{ margin: 0 }}>{explainError || 'Optional. Set AI_ROOT_CAUSE=1 and ANTHROPIC_API_KEY on the server to generate a plain-English root-cause summary.'}</p>
        )}
      </Card>

      <Card title={`Captured logs (${logs.length} redacted lines before crash)`}>
        {logs.length === 0 ? <p className="text-muted">No logs were captured.</p> : (
          <div style={{ maxHeight: 360, overflow: 'auto' }}>
            <Terminal lines={logs} id={`autopsy-${autopsy.id}`} />
          </div>
        )}
      </Card>
    </div>
  )
}
