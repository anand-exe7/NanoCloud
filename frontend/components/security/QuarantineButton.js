// Quarantine / incident mode (add-on 2). Owner or admin only (the API enforces it).
//   POST /apps/:repo/quarantine { reason? }, POST .../quarantine/release, GET .../quarantine (status),
//   GET .../quarantine/evidence (tar.gz, downloaded with the auth header).
// Props: { repoName, quarantined, onChange }. When `quarantined` is not given, the component loads the status itself.
import { useState, useEffect } from 'react'
import { Card, Badge, Modal } from '../ui'
import api from '../../lib/api'
import { formatDate } from '../../lib/utils'

export default function QuarantineButton({ repoName, quarantined, onChange }) {
  const controlled = quarantined !== undefined
  const [status, setStatus] = useState(controlled ? { quarantined } : null)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', err: false })

  const load = () => api.getQuarantine(repoName).then(setStatus).catch(e => setMsg({ text: e.message, err: true }))
  useEffect(() => { if (repoName) load() }, [repoName])
  useEffect(() => { if (controlled) setStatus(s => ({ ...(s || {}), quarantined })) }, [quarantined])

  const done = async (text) => { setMsg({ text, err: false }); await load(); if (onChange) onChange() }

  const quarantine = async () => {
    setBusy(true); setMsg({ text: '', err: false })
    try {
      const r = await api.quarantineApp(repoName, reason.trim())
      setOpen(false); setReason('')
      await done(r.contained ? 'App quarantined. Evidence was saved on the server.' : 'Evidence saved, but the app could not be contained. Check the server.')
    } catch (e) { setMsg({ text: e.message, err: true }) } finally { setBusy(false) }
  }

  const release = async () => {
    if (!confirm('Release the app? It will be reconnected to the network and resumed.')) return
    setBusy(true); setMsg({ text: '', err: false })
    try { await api.releaseQuarantine(repoName); await done('App released.') }
    catch (e) { setMsg({ text: e.message, err: true }) } finally { setBusy(false) }
  }

  const evidence = async () => {
    try { await api.downloadQuarantineEvidence(repoName) } catch (e) { setMsg({ text: e.message, err: true }) }
  }

  const isQ = !!status?.quarantined

  return (
    <Card title="Incident response">
      {isQ ? (
        <div style={{ border: '2px solid var(--danger, #c0392b)', borderRadius: 8, padding: 'var(--space-3)' }}>
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            <Badge variant="danger">Quarantined</Badge>
            <span className="text-sm">{status.since ? `since ${formatDate(status.since)}` : ''}{status.by ? ` by ${status.by}` : ''}</span>
          </div>
          {status.reason && <p className="text-sm">Reason: {status.reason}</p>}
          {status.contained === false && <p className="text-sm" style={{ color: 'var(--danger, #c0392b)' }}>The app could not be fully contained. Check the server.</p>}
          <p className="text-xs text-muted">The app is paused and cut off from the network. Evidence was saved before anything was changed.</p>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button className="btn btn-outline btn-sm" onClick={evidence}>Download evidence</button>
            <button className="btn btn-primary btn-sm" onClick={release} disabled={busy}>Release</button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">If you think this app is compromised, freeze it: Sentinel saves evidence first, then pauses it and cuts its network.</p>
          <button className="btn btn-danger" onClick={() => setOpen(true)} disabled={!status}>Quarantine</button>
        </>
      )}
      {msg.text && <p className="text-sm" style={{ color: msg.err ? 'var(--danger, #c0392b)' : 'inherit' }}>{msg.text}</p>}

      <Modal open={open} onClose={() => setOpen(false)} title={`Quarantine ${repoName}?`}>
        <p className="text-sm"><strong>The app will go offline.</strong> It will be paused and disconnected from the network, so users cannot reach it until you release it.</p>
        <p className="text-sm text-muted">Logs, processes and file changes are saved first so you can investigate.</p>
        <div className="form-group">
          <label className="form-label">Reason (optional)</label>
          <input className="form-input" type="text" maxLength={200} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: unknown process found" />
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn btn-danger" onClick={quarantine} disabled={busy}>{busy ? 'Quarantining…' : 'Quarantine now'}</button>
        </div>
      </Modal>
    </Card>
  )
}
