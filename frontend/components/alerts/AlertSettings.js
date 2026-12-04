// Alert channels for one app. Data: GET/PUT /apps/:repo/alerts, test via POST /apps/:repo/alerts/test.
// Webhook URLs come back masked ("https://hooks.slack.com/…ab12"); sending the mask back keeps the saved secret.
import { useState, useEffect } from 'react'
import { Card, LoadingState } from '../ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/AuthContext'

const EVENT_LABELS = {
  crash: 'The app crashes',
  rolled_back: 'A deployment is rolled back',
  deploy_failed: 'A deployment fails',
  quarantine: 'The app is quarantined',
}

export default function AlertSettings({ repoName }) {
  const { can } = useAuth()
  const canManage = can('app.manage', repoName) // viewers can read the settings but not change them
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState({ text: '', err: false })
  const [busy, setBusy] = useState('')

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
      setMsg({ text: 'Saved.', err: false })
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

  return (
    <Card title="Alerts">
      <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
        <div className="form-group">
          <label className="form-label">Slack webhook URL</label>
          <input className="form-input" type="text" autoComplete="off" placeholder="https://hooks.slack.com/services/…" value={form.slack_url} disabled={!canManage} onChange={e => set({ slack_url: e.target.value })} />
        </div>
        <div className="form-group">
          <label className="form-label">Discord webhook URL</label>
          <input className="form-input" type="text" autoComplete="off" placeholder="https://discord.com/api/webhooks/…" value={form.discord_url} disabled={!canManage} onChange={e => set({ discord_url: e.target.value })} />
          <p className="text-xs text-muted">Leave a field empty to remove that channel. Saved URLs are hidden here for safety.</p>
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

        <div>
          <label style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <input type="checkbox" checked={form.status_page_public} disabled={!canManage} onChange={e => set({ status_page_public: e.target.checked })} />
            <span className="text-sm">Public status page</span>
          </label>
          <p className="text-xs text-muted">
            Anyone with the link can see whether the app is up and a short list of recent incidents. Never logs, variables or commits.
            {form.status_page_public && <> Link: <a href={statusHref} target="_blank" rel="noreferrer">{statusHref}</a></>}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
          {canManage ? (
            <>
              <button className="btn btn-primary" onClick={save} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
              <button className="btn btn-outline" onClick={test} disabled={!!busy}>{busy === 'test' ? 'Sending…' : 'Send test alert'}</button>
            </>
          ) : <span className="text-sm text-muted">You can see these settings but not change them.</span>}
          {msg.text && <span className="text-sm" style={{ color: msg.err ? 'var(--danger, #c0392b)' : 'inherit' }}>{msg.text}</span>}
        </div>
        <p className="text-xs text-muted">Crash alerts include a link to the autopsy and a one-click rollback link that works for 24 hours.</p>
      </div>
    </Card>
  )
}
