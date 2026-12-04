// Flight Recorder: the crash autopsy. Data: GET /autopsies/:id
// { id, deployment_id, repo_name, detected_at, reason, exit_code, oom_killed, drill, log_tail[], metrics,
//   commit: { bad, good, changed_files[], diff_stat }, rolled_back_to, rollback_status, alert_sent,
//   suggestions[], ai_root_cause }
import { useState } from 'react'
import { Card, Badge } from '../ui'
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
    <>
      <Card title={`${autopsy.repo_name} — crash autopsy`} actions={autopsy.drill ? <Badge variant="info">DRILL</Badge> : null}>
        <div className="timeline">
          <Step title={REASON[autopsy.reason] || 'Crash detected'} badge={<Badge variant="danger">Crash</Badge>}>
            <div className="text-xs text-muted">
              {autopsy.detected_at ? formatDate(autopsy.detected_at) : ''}
              {autopsy.exit_code != null ? ` · exit code ${autopsy.exit_code}` : ''}
              {autopsy.oom_killed ? ' · killed for using too much memory' : ''}
            </div>
            {(metrics.cpu_percent != null || metrics.mem_percent != null) && (
              <div className="text-sm">Just before the crash: CPU {Math.round(metrics.cpu_percent || 0)}%, memory {Math.round(metrics.mem_percent || 0)}% of its limit.</div>
            )}
          </Step>

          <Step title="What changed" badge={<Badge variant="info">Code</Badge>}>
            {commit.bad ? (
              <>
                <div className="text-sm">
                  <span className="text-mono">{String(commit.good || 'previous').slice(0, 7)}</span> → <span className="text-mono">{String(commit.bad).slice(0, 7)}</span>
                  {files.length ? ` · ${files.length} file(s) changed` : ''}
                </div>
                {files.slice(0, 12).map(f => <div key={f} className="text-mono text-xs text-muted">{f}</div>)}
                {files.length > 12 && <div className="text-xs text-muted">and {files.length - 12} more</div>}
              </>
            ) : <div className="text-sm text-muted">No commit information was recorded.</div>}
          </Step>

          <Step title="Recovery" badge={<Badge variant={rb.variant}>Rollback</Badge>}>
            <div className="text-sm">{rb.text}{autopsy.rolled_back_to ? ` to ${autopsy.rolled_back_to}` : ''}.</div>
          </Step>

          <Step title="Alert" badge={<Badge variant={autopsy.alert_sent ? 'success' : 'default'}>Alert</Badge>} last>
            <div className="text-sm">{autopsy.alert_sent ? 'Your team was alerted.' : 'No alert was sent (no channel configured, or sending failed).'}</div>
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
          <p className="text-muted text-sm">{explainError || 'Optional. Needs AI_ROOT_CAUSE and an Anthropic key on the server; crash data leaves your server when used.'}</p>
        )}
      </Card>

      <Card title={`Last ${logs.length} log lines`}>
        {logs.length === 0 ? <p className="text-muted">No logs were captured.</p> : (
          <pre className="text-mono text-xs" style={{ maxHeight: 320, overflow: 'auto', whiteSpace: 'pre-wrap', margin: 0 }}>{logs.join('\n')}</pre>
        )}
      </Card>
    </>
  )
}
