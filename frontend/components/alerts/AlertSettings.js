// Alert channels for one app. Data: GET/PUT /apps/:repo/alerts, test via POST /apps/:repo/alerts/test.
// Webhook URLs come back masked ("https://hooks.slack.com/…ab12"); sending the mask back keeps the saved secret.
import { useState, useEffect } from 'react'
import { Card, Badge, LoadingState } from '../ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/AuthContext'

const EVENT_LABELS = {
  crash: 'The app crashes (includes autopsy + 24h rollback link)',
  rolled_back: 'A deployment is rolled back',
  deploy_failed: 'A deployment fails or is blocked by Pre-flight Guard',
  quarantine: 'The app is quarantined',
}

export default function AlertSettings({ repoName }) {
  const { can } = useAuth()
  const canManage = can('app.manage', repoName) // viewers can read the settings but not change them
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState({ text: '', err: false })
  const [busy, setBusy] = useState('')
  const [showGuide, setShowGuide] = useState(false)
  const [copiedStatus, setCopiedStatus] = useState(false)

  useEffect(() => {
    if (!repoName) return
    api.getAlertSettings(repoName)
      .then(s => setForm({
        slack_url: s.slack_url || '', discord_url: s.discord_url || '',
        enabled_events: s.enabled_events || [], status_page_public: !!s.status_page_public,
        available_events: s.available_events || Object.keys(EVENT_LABELS),
      }))
      .catch(e => { setForm(null); setMsg({ text: e.message, err: true }) })
  }, [repoName])

  if (!form) return <Card title="Alerts">{msg.text ? <p className="text-sm">{msg.text}</p> : <LoadingState />}</Card>

  const set = (patch) => setForm(f => ({ ...f, ...patch }))
  const toggleEvent = (e) => set({
    enabled_events: form.enabled_events.includes(e) ? form.enabled_events.filter(x => x !== e) : [...form.enabled_events, e],
  })

  const save = async () => {
    setBusy('save'); setMsg({ text: '', err: false })
    try {
      const s = await api.saveAlertSettings(repoName, {
        slack_url: form.slack_url, discord_url: form.discord_url,
        enabled_events: form.enabled_events, status_page_public: form.status_page_public,
      })
      set({ slack_url: s.slack_url, discord_url: s.discord_url, enabled_events: s.enabled_events, status_page_public: s.status_page_public })
      setMsg({ text: 'Alert settings saved.', err: false })
    } catch (e) { setMsg({ text: e.message, err: true }) } finally { setBusy('') }
  }

  const test = async () => {
    setBusy('test'); setMsg({ text: '', err: false })
    try {
      const r = await api.sendTestAlert(repoName)
      setMsg({ text: `Test sent to ${r.channels.join(' and ')}.`, err: false })
    } catch (e) { setMsg({ text: e.message, err: true }) } finally { setBusy('') }
  }

  const statusHref = `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/status/${encodeURIComponent(repoName)}`
  const copyStatusLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${statusHref}`)
      setCopiedStatus(true)
      setTimeout(() => setCopiedStatus(false), 2000)
    } catch {}
  }

  const hasSlack = Boolean(form.slack_url && form.slack_url.trim())
  const hasDiscord = Boolean(form.discord_url && form.discord_url.trim())

  return (
    <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
      <Card title="Alert Channels" actions={
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowGuide(g => !g)}>
          {showGuide ? 'Hide webhook guide' : 'How to get a webhook URL?'}
        </button>
      }>
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge variant={hasSlack ? 'success' : 'default'}>Slack: {hasSlack ? 'Configured' : 'Not set'}</Badge>
            <Badge variant={hasDiscord ? 'success' : 'default'}>Discord: {hasDiscord ? 'Configured' : 'Not set'}</Badge>
            <Badge variant={form.status_page_public ? 'success' : 'default'}>Status Page: {form.status_page_public ? 'Public' : 'Private'}</Badge>
            <Badge variant="info">{form.enabled_events.length} / {form.available_events.length} events enabled</Badge>
          </div>

          {showGuide && (
            <div className="card" style={{ background: 'var(--bg-subtle, rgba(255,255,255,0.02))' }}>
              <div className="card-body text-xs" style={{ display: 'grid', gap: 6, lineHeight: 1.55 }}>
                <div><strong>Discord (30 seconds):</strong> Open your server → Channel Settings (gear icon) → <strong>Integrations → Webhooks → New Webhook → Copy Webhook URL</strong> → paste below.</div>
                <div><strong>Slack:</strong> Open <code>api.slack.com/apps</code> → Create App → <strong>Incoming Webhooks</strong> → Add New Webhook to Workspace → copy the <code>https://hooks.slack.com/services/...</code> URL.</div>
              </div>
            </div>
          )}

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Slack webhook URL</label>
            <input className="form-input text-mono" type="text" autoComplete="off" placeholder="https://hooks.slack.com/services/…" value={form.slack_url} disabled={!canManage} onChange={e => set({ slack_url: e.target.value })} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Discord webhook URL</label>
            <input className="form-input text-mono" type="text" autoComplete="off" placeholder="https://discord.com/api/webhooks/…" value={form.discord_url} disabled={!canManage} onChange={e => set({ discord_url: e.target.value })} />
            <p className="text-xs text-muted" style={{ margin: '4px 0 0' }}>Leave empty to disconnect a channel. Saved URLs are masked for security.</p>
          </div>

          <div>
            <div className="form-label">Send an alert when</div>
            {form.available_events.map(e => (
              <label key={e} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', padding: '4px 0' }}>
                <input type="checkbox" checked={form.enabled_events.includes(e)} disabled={!canManage} onChange={() => toggleEvent(e)} />
                <span className="text-sm">{EVENT_LABELS[e] || e}</span>
              </label>
            ))}
          </div>

          <div style={{ paddingTop: 'var(--space-2)', borderTop: '1px solid var(--border)' }}>
            <label style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
              <input type="checkbox" checked={form.status_page_public} disabled={!canManage} onChange={e => set({ status_page_public: e.target.checked })} />
              <span className="text-sm"><strong>Public status page</strong> (no login required)</span>
            </label>
            <p className="text-xs text-muted" style={{ margin: '4px 0 0' }}>
              Shows live uptime and recent incidents — never exposes logs, env vars, or commit details.
            </p>
            {form.status_page_public && (
              <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                <a className="btn btn-outline btn-sm" href={statusHref} target="_blank" rel="noreferrer">Open Status Page</a>
                <button type="button" className="btn btn-ghost btn-sm" onClick={copyStatusLink}>{copiedStatus ? 'Copied!' : 'Copy link'}</button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            {canManage ? (
              <>
                <button className="btn btn-primary" onClick={save} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
                <button className="btn btn-outline" onClick={test} disabled={!!busy || (!hasSlack && !hasDiscord)}>{busy === 'test' ? 'Sending…' : 'Send test alert'}</button>
              </>
            ) : <span className="text-sm text-muted">You can see these settings but not change them.</span>}
            {msg.text && <span className="text-sm" style={{ color: msg.err ? 'var(--danger, #c0392b)' : 'inherit' }}>{msg.text}</span>}
          </div>
        </div>
      </Card>

      <Card title="Sample Crash Alert Preview">
        <div className="text-xs text-mono" style={{ padding: 12, borderRadius: 8, background: 'var(--bg-subtle, rgba(255,255,255,0.03))', border: '1px solid var(--border)', display: 'grid', gap: 6, lineHeight: 1.5 }}>
          <div><strong>[Sentinel Alert] {repoName} crashed (oom / exit 137)</strong></div>
          <div className="text-muted">Changed files: index.js · Auto-rollback: rolled back to previous working image</div>
          <div className="text-muted">Likely cause: Out of memory (exceeded 512 MB limit)</div>
          <div>Autopsy: <code>/sentinel/dashboard/apps/{repoName}/autopsy?id=aut_...</code></div>
          <div>One-click Rollback (valid 24h): <code>/sentinel/rollback/&lt;signed-token&gt;</code></div>
        </div>
      </Card>
    </div>
  )
}
