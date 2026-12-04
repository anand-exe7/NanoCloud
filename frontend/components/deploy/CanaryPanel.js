// Deploy strategy and canary rollouts for one app.
// Data: GET /apps/:repo/canary -> { strategy, current, history, ready }, PUT /apps/:repo/strategy,
//       POST /apps/:repo/canary/promote and /abort.
//
// A canary sends a growing share of traffic to the NEW version while the old one keeps serving the rest, and aborts by
// itself if the new version fails its health checks. This panel lets a team pick that strategy, watch a rollout and
// step in. What each role may do is decided by the server; the buttons just follow it.
import { useState, useEffect, useCallback, useRef } from 'react'
import { Card, Badge, LoadingState, Modal } from '../ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const PRESETS = [
  { id: 'careful', label: 'Careful: 5% → 25% → 50% → 100%', steps: [5, 25, 50, 100] },
  { id: 'standard', label: 'Standard: 10% → 50% → 100%', steps: [10, 50, 100] },
  { id: 'quick', label: 'Quick: 25% → 100%', steps: [25, 100] },
  { id: 'single', label: 'Health check only: 100% at once', steps: [100] },
]
const STEP_SECONDS = [[30, '30 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes'], [600, '10 minutes']]
const ERROR_LIMITS = [[0.01, '1%'], [0.05, '5%'], [0.1, '10%'], [0.2, '20%']]
const ACTIVE = ['running', 'promoting', 'promote_failed']
const HOLD_SECONDS = [[60, '1 minute'], [300, '5 minutes'], [900, '15 minutes'], [3600, '1 hour'], [14400, '4 hours']]

const presetOf = (steps) => (PRESETS.find(p => JSON.stringify(p.steps) === JSON.stringify(steps)) || {}).id || 'custom'
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function SplitBar({ weight }) {
  const w = Math.max(0, Math.min(100, weight || 0))
  return (
    <div>
      <div style={{ display: 'flex', height: 22, borderRadius: 6, overflow: 'hidden', border: '1px solid var(--border)' }} role="img" aria-label={`${100 - w}% old version, ${w}% new version`}>
        <div style={{ width: `${100 - w}%`, background: 'var(--surface-2, #e8e4da)', transition: 'width .4s' }} />
        <div style={{ width: `${w}%`, background: 'var(--signal, #FF4F00)', transition: 'width .4s' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }} className="text-xs text-muted">
        <span>Old version {100 - w}%</span><span>New version {w}%</span>
      </div>
    </div>
  )
}

function ProbeLine({ label, probe }) {
  const w = probe.window
  return (
    <div className="text-sm">
      <strong>{label}</strong>{' '}
      {w.probes === 0 ? <span className="text-muted">no checks yet in this step</span>
        : <span>{w.probes - w.failed} of {w.probes} health checks passed in this step{w.failed ? ` (${Math.round(w.error_rate * 100)}% failed)` : ''}</span>}
    </div>
  )
}

// Blue-green: the two versions side by side, the one serving traffic highlighted.
function BlueGreenCards({ cur }) {
  const box = (name, color, label, port, serving) => (
    <div style={{ flex: '1 1 200px', border: `2px solid ${serving ? color : 'var(--border)'}`, borderRadius: 12, padding: 'var(--space-3)', background: serving ? `${color}14` : 'transparent' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ color }}>{name}</strong>
        {serving ? <Badge variant="success">Serving 100%</Badge> : <Badge variant="neutral">Warm, no traffic</Badge>}
      </div>
      <div className="text-sm" style={{ marginTop: 4 }}>{label}</div>
      <div className="text-xs text-muted text-mono">port {port}</div>
    </div>
  )
  return (
    <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
      {box('Blue', '#2D5BFF', 'Old version (was running)', cur.stable.port, cur.serving === 'blue')}
      {box('Green', '#13804A', 'New version (this deployment)', cur.canary.port, cur.serving === 'green')}
    </div>
  )
}

function outcomeBadge(status) {
  if (status === 'promoted') return <Badge variant="success">Promoted</Badge>
  if (status === 'aborted') return <Badge variant="danger">Aborted</Badge>
  if (status === 'promote_failed') return <Badge variant="danger">Promotion failed</Badge>
  if (status === 'promoting') return <Badge variant="warning">Promoting</Badge>
  return <Badge variant="info">Running</Badge>
}

export default function CanaryPanel({ repoName }) {
  const { can } = useAuth()
  const canManage = can('app.manage', repoName)
  const canDeploy = can('app.deploy', repoName)

  const [data, setData] = useState(null)
  const [form, setForm] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [msg, setMsg] = useState({ text: '', err: false })
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState(null) // 'promote' | 'abort'
  const [reason, setReason] = useState('')
  const [left, setLeft] = useState(null)
  const dirtyRef = useRef(false)
  dirtyRef.current = dirty

  const load = useCallback(() => {
    if (!repoName) return Promise.resolve()
    return api.getCanary(repoName)
      .then(d => {
        setData(d)
        if (!dirtyRef.current) setForm({ ...d.strategy })
        setLeft(d.current && d.current.seconds_to_next_step != null ? d.current.seconds_to_next_step : null)
      })
      .catch(e => setMsg({ text: e.message, err: true }))
  }, [repoName])

  useEffect(() => { load() }, [load])

  // Poll while a rollout is active; tick the countdown every second in between.
  const active = data && data.current && ACTIVE.includes(data.current.status)
  useEffect(() => {
    if (!active) return undefined
    const poll = setInterval(load, 3000)
    const tick = setInterval(() => setLeft(l => (l == null ? l : Math.max(0, l - 1))), 1000)
    return () => { clearInterval(poll); clearInterval(tick) }
  }, [active, load])

  if (!data || !form) return <Card title="Deploy strategy">{msg.text ? <p className="text-sm">{msg.text}</p> : <LoadingState />}</Card>

  const cur = data.current
  const ready = data.ready || { ok: false }
  const setF = (patch) => { setForm(f => ({ ...f, ...patch })); setDirty(true); setMsg({ text: '', err: false }) }

  const save = async () => {
    setBusy('save'); setMsg({ text: '', err: false })
    try {
      await api.setStrategy(repoName, {
        strategy: form.strategy, steps: form.steps, step_seconds: form.step_seconds, max_error_rate: form.max_error_rate,
        bluegreen_hold_seconds: form.bluegreen_hold_seconds,
      })
      setDirty(false)
      await load()
      setMsg({
        text: form.strategy === 'canary' ? 'Saved. The next deployment will start as a canary.'
          : form.strategy === 'bluegreen' ? 'Saved. The next deployment starts as green next to the running (blue) version.'
            : 'Saved. Deployments replace the running version directly.',
        err: false,
      })
    } catch (e) { setMsg({ text: e.message, err: true }) } finally { setBusy('') }
  }

  const act = async (kind) => {
    setBusy(kind); setMsg({ text: '', err: false })
    try {
      if (kind === 'promote') await api.promoteCanary(repoName)
      else if (kind === 'blue' || kind === 'green') await api.switchBlueGreen(repoName, kind)
      else await api.abortCanary(repoName, reason.trim() || undefined)
      setConfirm(null); setReason('')
      await load()
    } catch (e) { setMsg({ text: e.message, err: true }); setConfirm(null) } finally { setBusy('') }
  }

  const history = (data.history || []).filter(h => !cur || h.id !== cur.id)

  return (
    <>
      <Card title="Deploy strategy">
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <div>
            {[['standard', 'Standard', 'The new version replaces the running one once it is healthy.'],
              ['canary', 'Canary', 'The new version starts with a small share of traffic and grows step by step. If it fails its health checks it is removed and the old version keeps serving.'],
              ['bluegreen', 'Blue-green', 'The new version (green) starts next to the running one (blue) and takes all traffic at once. Blue stays warm, so switching back is instant. If green fails its health checks, traffic goes back to blue by itself.']].map(([id, name, help]) => (
              <label key={id} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-start', padding: '6px 0' }}>
                <input type="radio" name="strategy" checked={form.strategy === id} disabled={!canManage} onChange={() => setF({ strategy: id })} />
                <span><strong>{name}</strong><br /><span className="text-xs text-muted">{help}</span></span>
              </label>
            ))}
          </div>

          {form.strategy === 'bluegreen' && (
            <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
              <div className="form-group">
                <label className="form-label">Keep blue warm (instant switch back) for</label>
                <select className="form-input" disabled={!canManage} value={form.bluegreen_hold_seconds} onChange={e => setF({ bluegreen_hold_seconds: Number(e.target.value) })}>
                  {!HOLD_SECONDS.some(([v]) => v === form.bluegreen_hold_seconds) && <option value={form.bluegreen_hold_seconds}>{form.bluegreen_hold_seconds} seconds</option>}
                  {HOLD_SECONDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <p className="text-xs text-muted">After that, if green stayed healthy, it becomes the running version with no downtime and blue is removed.</p>
              </div>
              {!ready.ok && (
                <p className="text-sm" style={{ color: 'var(--warning, #b7791f)', margin: 0 }}>
                  Blue-green cannot run for this app yet, so deployments will be standard until it can. {ready.reason}
                </p>
              )}
            </div>
          )}

          {form.strategy === 'canary' && (
            <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
              <div className="form-group">
                <label className="form-label">Traffic steps</label>
                <select className="form-input" disabled={!canManage} value={presetOf(form.steps)} onChange={e => { const p = PRESETS.find(x => x.id === e.target.value); if (p) setF({ steps: p.steps }) }}>
                  {presetOf(form.steps) === 'custom' && <option value="custom">Custom: {form.steps.join('% → ')}%</option>}
                  {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Each step must stay healthy for</label>
                <select className="form-input" disabled={!canManage} value={form.step_seconds} onChange={e => setF({ step_seconds: Number(e.target.value) })}>
                  {!STEP_SECONDS.some(([v]) => v === form.step_seconds) && <option value={form.step_seconds}>{form.step_seconds} seconds</option>}
                  {STEP_SECONDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Abort if more of the new version&apos;s health checks fail than</label>
                <select className="form-input" disabled={!canManage} value={form.max_error_rate} onChange={e => setF({ max_error_rate: Number(e.target.value) })}>
                  {!ERROR_LIMITS.some(([v]) => v === form.max_error_rate) && <option value={form.max_error_rate}>{Math.round(form.max_error_rate * 1000) / 10}%</option>}
                  {ERROR_LIMITS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <p className="text-xs text-muted">It also aborts after 3 failed checks in a row, or if the new version stops running.</p>
              </div>
              {!ready.ok && (
                <p className="text-sm" style={{ color: 'var(--warning, #b7791f)', margin: 0 }}>
                  Canary cannot run for this app yet, so deployments will be standard until it can. {ready.reason}
                </p>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            {canManage
              ? <button className="btn btn-primary" onClick={save} disabled={!dirty || busy === 'save'}>{busy === 'save' ? 'Saving…' : 'Save strategy'}</button>
              : <span className="text-sm text-muted">You can see the strategy but not change it.</span>}
            {msg.text && <span className="text-sm" style={{ color: msg.err ? 'var(--danger, #c0392b)' : 'inherit' }}>{msg.text}</span>}
          </div>
        </div>
      </Card>

      {cur && (
        <Card title="Latest rollout" actions={outcomeBadge(cur.status)}>
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            {cur.mode === 'bluegreen' && ACTIVE.includes(cur.status)
              ? <BlueGreenCards cur={cur} />
              : <SplitBar weight={ACTIVE.includes(cur.status) ? cur.weight : (cur.status === 'promoted' ? 100 : 0)} />}

            {cur.status === 'running' && cur.mode === 'bluegreen' && (
              <div className="text-sm">
                {cur.serving === 'green'
                  ? <>Green is serving. {left != null ? <>Blue stays warm for <strong>{mmss(left)}</strong> more; then green becomes final if it stays healthy.</> : 'Waiting for health checks.'}</>
                  : <>Traffic is back on blue. Green keeps running so you can switch to it again, or abort to remove it.</>}
              </div>
            )}
            {cur.status === 'running' && cur.mode !== 'bluegreen' && (
              <div className="text-sm">
                Step <strong>{cur.step_index + 1}</strong> of {cur.steps.length} ({cur.steps.join('% → ')}%) ·{' '}
                {left != null ? <>next step in <strong>{mmss(left)}</strong> if it stays healthy</> : 'waiting'}
              </div>
            )}
            {cur.status === 'promoting' && <p className="text-sm" style={{ margin: 0 }}>Promoting: all traffic is on the new version while the old container is replaced. No downtime.</p>}
            {(cur.status === 'aborted' || cur.status === 'promote_failed') && cur.abort_reason && (
              <p className="text-sm" style={{ margin: 0, color: 'var(--danger, #c0392b)' }}>{cur.abort_reason}</p>
            )}
            {cur.status === 'promoted' && <p className="text-sm" style={{ margin: 0 }}>The new version is now the running version.</p>}

            {ACTIVE.includes(cur.status) && (
              <div style={{ display: 'grid', gap: 4 }}>
                <ProbeLine label={cur.mode === 'bluegreen' ? 'Green (new):' : 'New version:'} probe={cur.canary} />
                <ProbeLine label={cur.mode === 'bluegreen' ? 'Blue (old):' : 'Old version:'} probe={cur.stable} />
              </div>
            )}

            {ACTIVE.includes(cur.status) && cur.status !== 'promoting' && (
              canDeploy ? (
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  {cur.mode === 'bluegreen' && cur.status === 'running' && (cur.serving === 'green'
                    ? <button className="btn btn-outline" onClick={() => act('blue')} disabled={!!busy}>{busy === 'blue' ? 'Switching…' : 'Switch back to blue (instant)'}</button>
                    : <button className="btn btn-outline" onClick={() => act('green')} disabled={!!busy}>{busy === 'green' ? 'Switching…' : 'Switch to green'}</button>)}
                  <button className="btn btn-primary" onClick={() => setConfirm('promote')} disabled={!!busy}>{cur.status === 'promote_failed' ? 'Promote again' : cur.mode === 'bluegreen' ? 'Make green final now' : 'Promote now'}</button>
                  {cur.status === 'running' && <button className="btn btn-danger" onClick={() => setConfirm('abort')} disabled={!!busy}>Abort</button>}
                </div>
              ) : <p className="text-xs text-muted" style={{ margin: 0 }}>Only people who can deploy this app can promote or abort.</p>
            )}

            {cur.events && cur.events.length > 0 && (
              <div>
                <div className="form-label">What happened</div>
                {cur.events.slice().reverse().map((e, i) => (
                  <div key={i} className="text-xs" style={{ padding: '2px 0' }}>
                    <span className="text-muted">{formatDate(e.at)}</span> · {e.message}
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted" style={{ margin: 0 }}>{cur.note}</p>
          </div>
        </Card>
      )}

      {history.length > 0 && (
        <Card title="Earlier rollouts">
          {history.map(h => (
            <div key={h.id} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', padding: 'var(--space-2) 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
              {outcomeBadge(h.status)}
              <span className="text-mono text-xs">{(h.deployment_id || '').replace(`deploy-${repoName}-`, '')}</span>
              <span className="text-xs text-muted" style={{ flex: 1 }}>{h.abort_reason || `${(h.steps || []).join('% → ')}%`}</span>
              <span className="text-xs text-muted">{h.finished_at ? formatDate(h.finished_at) : ''}</span>
            </div>
          ))}
        </Card>
      )}

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm === 'promote' ? 'Promote the new version?' : 'Abort this rollout?'}>
        {confirm === 'promote' ? (
          <p className="text-sm">All traffic moves to the new version, then the running container is replaced by it. There is no downtime. The remaining steps are skipped.</p>
        ) : (
          <>
            <p className="text-sm">The new version is removed and the old version keeps serving everything. This deployment is marked as failed.</p>
            <div className="form-group">
              <label className="form-label">Reason (optional)</label>
              <input className="form-input" maxLength={200} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: errors in the logs" />
            </div>
          </>
        )}
        <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
          <button className={`btn ${confirm === 'abort' ? 'btn-danger' : 'btn-primary'}`} onClick={() => act(confirm)} disabled={!!busy}>
            {busy ? 'Working…' : confirm === 'promote' ? 'Promote' : 'Abort rollout'}
          </button>
        </div>
      </Modal>
    </>
  )
}
