// Chaos Drill (add-on 6): kills the app container on purpose and measures how fast it comes back.
//   POST /apps/:repo/chaos { confirm: true } -> { drill_id }, then poll GET /apps/:repo/chaos/:drillId
// The server must have CHAOS_DRILL=1 (the API answers 403 otherwise).
import { useState, useEffect, useRef } from 'react'
import { Card, Badge, Modal } from '../ui'
import api from '../../lib/api'

const DONE = ['recovered', 'not_recovered', 'abandoned']
const POLL_MS = 2000

function Row({ done, label, detail }) {
  return (
    <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'baseline', padding: '2px 0' }}>
      <span style={{ width: 16 }}>{done ? '✓' : '…'}</span>
      <span className="text-sm"><strong>{label}</strong> {detail}</span>
    </div>
  )
}

export default function ChaosDrillButton({ repoName }) {
  const [open, setOpen] = useState(false)
  const [drill, setDrill] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const poll = (id) => {
    api.getChaosDrill(repoName, id)
      .then(d => { setDrill(d); if (!DONE.includes(d.status)) timer.current = setTimeout(() => poll(id), POLL_MS) })
      .catch(e => { setError(e.message) })
  }

  const start = async () => {
    setBusy(true); setError('')
    try {
      const r = await api.startChaosDrill(repoName)
      setOpen(false)
      setDrill({ drill_id: r.drill_id, status: r.status })
      poll(r.drill_id)
    } catch (e) {
      setError(e.status === 403 ? 'Chaos Drill is switched off on this server. The administrator can enable it with CHAOS_DRILL=1.' : e.message)
      setOpen(false)
    } finally { setBusy(false) }
  }

  const running = drill && !DONE.includes(drill.status)
  const s = drill?.status

  return (
    <Card title="Test my recovery">
      <p className="text-sm text-muted">Kills the running app on purpose and measures how long until it is back. Use it to find out whether recovery really works before a real crash does.</p>
      <button className="btn btn-outline" onClick={() => setOpen(true)} disabled={busy || running}>{running ? 'Drill running…' : 'Start drill'}</button>
      {error && <p className="text-sm" style={{ color: 'var(--danger, #c0392b)' }}>{error}</p>}

      {drill && (
        <div style={{ marginTop: 'var(--space-3)' }}>
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <Badge variant="info">DRILL</Badge>
            <Badge variant={s === 'recovered' ? 'success' : s === 'not_recovered' || s === 'abandoned' ? 'danger' : 'warning'}>{String(s).replace('_', ' ')}</Badge>
          </div>
          <Row done label="Killed" detail="the container was stopped" />
          <Row done={drill.detection_seconds != null || ['down', 'recovered', 'not_recovered'].includes(s)} label="Detected"
            detail={drill.detection_seconds != null ? `after ${drill.detection_seconds}s` : ''} />
          <Row done={s === 'recovered'} label="Recovered" detail={drill.recovery_seconds != null ? `after ${drill.recovery_seconds}s` : ''} />
          {s === 'recovered' && (
            <p className="text-sm">
              Recovery took <strong>{drill.recovery_seconds}s</strong>.
              {drill.rolled_back ? ' The app came back on its previous version, because recovery works by rolling back.' : ' The app came back on the same version.'}
            </p>
          )}
          {s === 'not_recovered' && (
            <p className="text-sm" style={{ color: 'var(--danger, #c0392b)' }}>
              Nothing brought the app back in time{drill.restored_by_sentinel ? ', so Sentinel started it again to finish the drill' : ''}. That means your app does not recover on its own: this is the thing to fix.
            </p>
          )}
          {s === 'abandoned' && <p className="text-sm text-muted">{drill.error || 'The drill could not finish.'}</p>}
          {drill.autopsy_id && (
            <p className="text-xs"><a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/dashboard/apps/${encodeURIComponent(repoName)}/autopsy?id=${encodeURIComponent(drill.autopsy_id)}`}>See the autopsy of this drill</a></p>
          )}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={`Kill ${repoName} on purpose?`}>
        <p className="text-sm"><strong>The app will be down</strong> until it recovers, which can take a few minutes. Real users will see errors.</p>
        <p className="text-sm text-muted">If it recovers by rolling back, it will be running its previous version afterwards. Alerts from the drill are labelled DRILL.</p>
        <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn btn-danger" onClick={start} disabled={busy}>{busy ? 'Starting…' : 'Kill it and measure'}</button>
        </div>
      </Modal>
    </Card>
  )
}
