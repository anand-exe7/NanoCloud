// Free public URL for one app through a Cloudflare tunnel (quick or named token).
// Data: GET/POST /apps/:repo/tunnel. Permissions are enforced on the server (app.manage).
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
  const [mode, setMode] = useState('quick')
  const [hours, setHours] = useState(24)
  const [token, setToken] = useState('')
  const [publicUrl, setPublicUrl] = useState('')
  const [editingUrl, setEditingUrl] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const load = useCallback(() => api.getTunnel(repoName).then((data) => {
    setS(data)
    if (data?.mode) setMode(data.mode)
    if (data?.public_url) setPublicUrl(prev => prev || data.public_url)
  }).catch(e => setError(e.message)), [repoName])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!s || !['starting', 'restarting'].includes(s.status)) return undefined
    const id = setInterval(load, 2000)
    return () => clearInterval(id)
  }, [s, load])

  const startTunnel = async () => {
    setBusy(true); setError(''); setCopied(false)
    try {
      const payload = mode === 'named'
        ? { enabled: true, mode: 'named', ...(token.trim() ? { token: token.trim() } : {}), ...(publicUrl.trim() ? { public_url: publicUrl.trim() } : {}) }
        : { enabled: true, mode: 'quick', hours }
      const next = await api.setTunnel(repoName, payload)
      setS(next)
      setToken('') // never keep raw token in component state after saving
      setEditingUrl(false)
    } catch (e) { setError(e.message); load() } finally { setBusy(false) }
  }

  const savePublicUrl = async (e) => {
    e.preventDefault()
    if (!publicUrl.trim()) return
    setBusy(true); setError('')
    try {
      const next = await api.setTunnel(repoName, { update_url: true, public_url: publicUrl.trim() })
      setS(next)
      setEditingUrl(false)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const stopTunnel = async (clearToken = false) => {
    setBusy(true); setError(''); setCopied(false)
    try {
      const next = await api.setTunnel(repoName, { enabled: false, clear_token: clearToken })
      setS(next)
      setEditingUrl(false)
      if (clearToken) { setToken(''); setPublicUrl(''); setMode('quick') }
    } catch (e) { setError(e.message); load() } finally { setBusy(false) }
  }

  const copy = async () => {
    if (!s?.url) return
    try { await navigator.clipboard.writeText(s.url); setCopied(true) } catch { setCopied(false) }
  }

  if (!s) return <Card title="Public URL">{error ? <p className="text-sm" style={{ color: 'var(--red)' }}>{error}</p> : <LoadingState />}</Card>

  const [variant, label] = STATUS[s.status] || STATUS.stopped
  const on = s.status === 'running'
  const isNamedRunning = on && s.mode === 'named'
  const serviceHint = s.local_service_url || 'http://127.0.0.1:4000'
  const needsHostnameStep = isNamedRunning && !s.url

  return (
    <Card title="Public URL" actions={<Badge variant={variant}>{isNamedRunning ? (s.url ? 'Custom Domain' : 'Token Verified') : label}</Badge>}>
      <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
        <p className="text-sm" style={{ margin: 0 }}>
          Share this app on the internet through a <strong>Cloudflare Tunnel</strong> — works behind home/office NAT with no open firewall ports and automatic HTTPS.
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
            {s.url && !editingUrl ? (
              <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <input className="form-input text-mono" readOnly value={s.url} onFocus={e => e.target.select()} style={{ flex: '1 1 280px' }} aria-label="Public URL" />
                <button className="btn btn-outline" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
                <a className="btn btn-outline" href={s.url} target="_blank" rel="noopener noreferrer">Open</a>
                {isNamedRunning && canSwitch && (
                  <button className="btn btn-ghost btn-sm" onClick={() => { setPublicUrl(s.url || ''); setEditingUrl(true) }}>Edit URL</button>
                )}
              </div>
            ) : isNamedRunning && canSwitch ? (
              <form onSubmit={savePublicUrl} style={{ display: 'grid', gap: 'var(--space-2)' }}>
                <p className="text-xs" style={{ margin: 0, color: 'var(--green, #22c55e)' }}>
                  ✓ Connector verified &amp; live with Cloudflare! Now click <strong>Next</strong> in Cloudflare Zero Trust, add a <strong>Public Hostname</strong> pointing to <code>{serviceHint}</code>, then save your URL here:
                </p>
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="form-input text-mono"
                    placeholder={`https://${repoName}.yourdomain.com`}
                    value={publicUrl}
                    onChange={e => setPublicUrl(e.target.value)}
                    style={{ flex: '1 1 260px' }}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !publicUrl.trim()}>
                    {busy ? 'Saving…' : 'Save URL'}
                  </button>
                  {s.url && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingUrl(false)}>Cancel</button>
                  )}
                </div>
              </form>
            ) : (
              <p className="text-sm" style={{ margin: 0 }}>Named Cloudflare tunnel connected.</p>
            )}
            <span className="text-xs text-muted">
              Connected since {formatDate(s.started_at)}
              {s.mode === 'named'
                ? ' · permanent named tunnel (stays on across restarts until switched off)'
                : ` · switches itself off ${formatDate(s.expires_at)}${s.via === 'nginx' ? ' · goes through nginx, so canary and blue-green weights apply' : ' · goes straight to the app’s port'}`}
            </span>
          </div>
        ) : (
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            {s.status === 'error' && s.error ? <span style={{ color: 'var(--red)' }}>Last attempt failed: {s.error}</span>
              : s.status === 'starting' || s.status === 'restarting' ? 'Connecting to Cloudflare…'
                : s.stop_reason ? `Off: ${s.stop_reason}` : 'Off. Nobody outside your server can reach the app through a tunnel.'}
          </p>
        )}

        {s.available && (canSwitch ? (
          on ? (
            <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
              <button className="btn btn-danger" onClick={() => stopTunnel(false)} disabled={busy}>{busy ? 'Stopping…' : 'Switch off'}</button>
              {s.has_token && (
                <button className="btn btn-ghost btn-sm" onClick={() => stopTunnel(true)} disabled={busy}>Disconnect &amp; forget token</button>
              )}
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
              <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === 'quick' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setMode('quick')}
                >
                  Quick tunnel (no account)
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === 'named' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setMode('named')}
                >
                  Named tunnel (custom domain)
                </button>
              </div>

              {mode === 'quick' ? (
                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                  <select className="form-input" value={hours} onChange={e => setHours(Number(e.target.value))} style={{ width: 'auto' }} aria-label="Switch off after">
                    {HOURS.map(([v, l]) => <option key={v} value={v}>Off after {l}</option>)}
                  </select>
                  <button className="btn btn-primary" onClick={startTunnel} disabled={busy}>{busy ? 'Starting…' : 'Make public'}</button>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Step 1 — Cloudflare Tunnel Token {s.has_token && <span className="text-xs text-muted">(encrypted token already saved)</span>}</label>
                    <input
                      type="password"
                      className="form-input text-mono"
                      placeholder={s.has_token ? 'Leave blank to reuse saved encrypted token, or paste a new one' : 'Paste eyJhIjoi... token from Cloudflare'}
                      value={token}
                      onChange={e => setToken(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Step 2 — Public URL <span className="text-xs text-muted">(optional now — you can save this after verifying the token)</span></label>
                    <input
                      type="text"
                      className="form-input text-mono"
                      placeholder={`https://${repoName}.yourdomain.com`}
                      value={publicUrl}
                      onChange={e => setPublicUrl(e.target.value)}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" onClick={startTunnel} disabled={busy || (!token.trim() && !s.has_token)}>
                      {busy ? 'Verifying & connecting…' : (publicUrl.trim() ? 'Verify & Connect' : 'Verify & Connect Token')}
                    </button>
                    {s.has_token && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => stopTunnel(true)} disabled={busy}>Forget saved token</button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowGuide(g => !g)}>
                      {showGuide ? 'Hide setup guide' : 'Why use this & how to get a token?'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        ) : <p className="text-xs text-muted" style={{ margin: 0 }}>Only people who can manage this app can switch the public URL.</p>)}

        {(showGuide || needsHostnameStep || (mode === 'named' && !on && !s.has_token)) && (
          <div className="card" style={{ background: 'var(--bg-subtle, rgba(255,255,255,0.02))' }}>
            <div className="card-body text-xs" style={{ display: 'grid', gap: 8, lineHeight: 1.55 }}>
              <div>
                <strong>Why use a Named Tunnel?</strong>
                <div className="text-muted">
                  Quick tunnels give a random <code>*.trycloudflare.com</code> link that changes every restart. A Named Tunnel gives you a <strong>permanent custom HTTPS domain</strong> (e.g. <code>{repoName}.yourdomain.com</code>) that survives restarts and works behind NAT/firewalls with <strong>zero open router ports</strong> — <code>cloudflared</code> opens an outbound encrypted link to Cloudflare&apos;s edge, and Sentinel encrypts your token at rest with your keyring.
                </div>
              </div>
              <div>
                <strong>How to connect your domain (exact order):</strong>
                <ol style={{ margin: '4px 0 0 18px', padding: 0, display: 'grid', gap: 4 }}>
                  <li>Add your domain to a free Cloudflare account, then open <strong>Cloudflare Zero Trust</strong> (<code>one.dash.cloudflare.com</code>) → <strong>Networks → Tunnels → Create a tunnel → Cloudflared</strong>.</li>
                  <li>Copy only the long token after <code>--token</code> / <code>install</code> (starts with <code>eyJ...</code>), paste it in <strong>Step 1</strong> above (leave Public URL blank), and click <strong>Verify &amp; Connect Token</strong> — Cloudflare will detect the connector and unlock its <strong>Next</strong> button.</li>
                  <li>Click <strong>Next</strong> in Cloudflare → add a <strong>Public Hostname</strong> (e.g. <code>{repoName}.yourdomain.com</code>) pointing to Service URL <code>{serviceHint}</code> (Type: <code>HTTP</code>) → Save.</li>
                  <li>Paste that <code>https://{repoName}.yourdomain.com</code> URL into Sentinel and click <strong>Save URL</strong> (no disconnect needed).</li>
                </ol>
              </div>
            </div>
          </div>
        )}

        {error && <p className="text-sm" style={{ color: 'var(--red)', margin: 0 }}>{error}</p>}
        {mode === 'quick' && !isNamedRunning && (
          <p className="text-xs" style={{ margin: 0, color: 'var(--yellow)' }}>⚠ Temporary address. {s.note}</p>
        )}
      </div>
    </Card>
  )
}
