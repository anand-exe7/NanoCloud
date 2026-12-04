// Failure Playbooks: "likely cause" suggestions on the autopsy page.
// Suggestion: { id, title, explanation, confidence: 'likely', action: { type, label, ... } | null }
// These are heuristics, so they are always labelled "likely" and nothing is applied without a click.
import { useState } from 'react'
import Link from 'next/link'
import { Card, Badge } from '../ui'
import api from '../../lib/api'

function Action({ repoName, action }) {
  const [state, setState] = useState({ busy: false, msg: '', err: false })
  if (!action) return null

  if (action.type === 'open_env_page') {
    const key = action.key ? `&key=${encodeURIComponent(action.key)}` : ''
    return <Link className="btn btn-outline btn-sm" href={`/dashboard/apps/${encodeURIComponent(repoName)}?tab=env${key}`}>{action.label || 'Open environment variables'}</Link>
  }
  if (action.type === 'set_container_port') {
    const apply = async () => {
      if (!confirm(`Set the container port of ${repoName} to ${action.port}? It takes effect on the next deploy.`)) return
      setState({ busy: true, msg: '', err: false })
      try {
        await api.updateAppConfig(repoName, { container_port: action.port })
        setState({ busy: false, msg: `Container port set to ${action.port}. Deploy again to apply it.`, err: false })
      } catch (e) { setState({ busy: false, msg: e.message, err: true }) }
    }
    return (
      <>
        <button className="btn btn-primary btn-sm" disabled={state.busy} onClick={apply}>{action.label || `Set container port to ${action.port}`}</button>
        {state.msg && <span className="text-xs" style={{ marginLeft: 8, color: state.err ? 'var(--danger, #c0392b)' : 'inherit' }}>{state.msg}</span>}
      </>
    )
  }
  if (action.type === 'raise_memory_limit') {
    return <span className="text-xs text-muted">{action.label}: limit is {action.current_limit_mb} MB, try {action.suggested_limit_mb} MB (set by the server administrator).</span>
  }
  return action.label ? <span className="text-xs text-muted">{action.label}</span> : null
}

export default function FixSuggestions({ repoName, suggestions }) {
  const list = Array.isArray(suggestions) ? suggestions : []
  if (list.length === 0) {
    return (
      <Card title="Failure Playbooks (likely cause & fix)">
        <p className="text-sm text-muted" style={{ margin: 0 }}>
          Checked 6 playbooks (Out of memory, Port mismatch, Database unreachable, Missing env var, Missing module, Permission denied) — no specific pattern matched these crash logs. Inspect the captured log lines below for details.
        </p>
      </Card>
    )
  }
  return (
    <Card title="Failure Playbooks (likely cause & fix)">
      {list.map((s, i) => (
        <div key={s.id || i} style={{ padding: 'var(--space-2) 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <strong>{s.title}</strong>
            <Badge variant="warning">likely</Badge>
          </div>
          <p className="text-sm" style={{ margin: '4px 0' }}>{s.explanation}</p>
          <Action repoName={repoName} action={s.action} />
        </div>
      ))}
      <p className="text-xs text-muted" style={{ marginTop: 'var(--space-2)' }}>These suggestions are pattern matches on the crash and its logs. Check them before you act.</p>
    </Card>
  )
}
