// Free public URL for one app through a Cloudflare quick tunnel. Data: GET/POST /apps/:repo/tunnel.
// What each role may do is decided by the server (app.manage to switch); the switch just follows it.
import { useState, useEffect, useCallback } from 'react'
import { Card, Badge, LoadingState } from '../ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const HOURS = [[1, '1 hour'], [4, '4 hours'], [24, '24 hours'], [72, '3 days'], [168, '7 days']]
const STATUS = {
  running: ['success', 'Public'], starting: ['warning', 'Starting'], restarting: ['warning', 'Restarting'],
  error: ['error', 'Error'], stopped: ['neutral', 'Off'],
}

export default function PublicUrl({ repoName }) {
  const { can } = useAuth()
  const canSwitch = can('app.manage', repoName)
  const [s, setS] = useState(null)
  const [hours, setHours] = useState(24)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const load = useCallback(() => api.getTunnel(repoName).then(setS).catch(e => setError(e.message)), [repoName])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!s || !['starting', 'restarting'].includes(s.status)) return undefined
    const id = setInterval(load, 2000)
    return () => clearInterval(id)
  }, [s, load])

  const toggle = async (enabled) => {
    setBusy(true); setError(''); setCopied(false)
    try { setS(await api.setTunnel(repoName, enabled ? { enabled, hours } : { enabled })) }
    catch (e) { setError(e.message); load() } finally { setBusy(false) }
  }
  const copy = async () => { try { await navigator.clipboard.writeText(s.url); setCopied(true) } catch { setCopied(false) } }

  if (!s) return <Card title="Public URL">{error ? <p className="text-sm" style={{ color: 'var(--red)' }}>{error}</p> : <LoadingState />}</Card>

  const [variant, label] = STATUS[s.status] || STATUS.stopped
  const on = s.status === 'running'

  return (
    <Card title="Public URL" actions={<Badge variant={variant}>{label}</Badge>}>
      <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
        <p className="text-sm" style={{ margin: 0 }}>
          Share this app on the internet with one switch: a free <strong>Cloudflare quick tunnel</strong>. No domain, no open ports, no cost.
        </p>

        {!s.available ? (
          <div className="card" style={{ borderColor: 'var(--yellow)' }}>
            <div className="card-body text-sm" style={{ display: 'grid', gap: 6 }}>
              <strong>cloudflared is not installed on this server.</strong>
              <span>{s.install_help}</span>
            </div>
          </div>
        ) : on ? (
          <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <input className="form-input text-mono" readOnly value={s.url} onFocus={e => e.target.select()} style={{ flex: '1 1 280px' }} aria-label="Public URL" />
              <button className="btn btn-outline" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
              <a className="btn btn-outline" href={s.url} target="_blank" rel="noopener noreferrer">Open</a>
            </div>
            <span className="text-xs text-muted">
              Public since {formatDate(s.started_at)} · switches itself off {formatDate(s.expires_at)}
              {s.via === 'nginx' ? ' · goes through nginx, so canary and blue-green weights apply' : ' · goes straight to the app’s port'}
            </span>
          </div>
        ) : (
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            {s.status === 'error' && s.error ? <span style={{ color: 'var(--red)' }}>Last attempt failed: {s.error}</span>
              : s.status === 'starting' || s.status === 'restarting' ? 'Getting an address from Cloudflare…'
                : s.stop_reason ? `Off: ${s.stop_reason}` : 'Off. Nobody outside your server can reach the app through a tunnel.'}
          </p>
        )}

        {s.available && (canSwitch ? (
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            {on ? (
              <button className="btn btn-danger" onClick={() => toggle(false)} disabled={busy}>{busy ? 'Stopping…' : 'Switch off'}</button>
            ) : (
              <>
                <select className="form-input" value={hours} onChange={e => setHours(Number(e.target.value))} style={{ width: 'auto' }} aria-label="Switch off after">
                  {HOURS.map(([v, l]) => <option key={v} value={v}>Off after {l}</option>)}
                </select>
                <button className="btn btn-primary" onClick={() => toggle(true)} disabled={busy}>{busy ? 'Starting…' : 'Make public'}</button>
              </>
            )}
          </div>
        ) : <p className="text-xs text-muted" style={{ margin: 0 }}>Only people who can manage this app can switch the public URL.</p>)}

        {error && <p className="text-sm" style={{ color: 'var(--red)', margin: 0 }}>{error}</p>}
        <p className="text-xs" style={{ margin: 0, color: 'var(--yellow)' }}>⚠ Temporary address. {s.note}</p>
      </div>
    </Card>
  )
}
