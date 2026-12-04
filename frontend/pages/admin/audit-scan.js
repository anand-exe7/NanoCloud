// Security audit scan (owner only): score, failed checks with fix steps, history. Data: /audit-scan, /latest, /history.
import { useState, useEffect, useCallback } from 'react'
import Layout from '../../components/Layout'
import { Badge, PageHeader, NoAccess, LoadingState } from '../../components/ui'
import api from '../../lib/api'
import { useAuth, useGuard } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const STATUS = { fail: ['error', 'Fail'], warn: ['warning', 'Warning'], pass: ['success', 'Pass'], skip: ['neutral', 'Skipped'] }
const SEV = { high: 'High', medium: 'Medium', low: 'Low' }
const colorFor = (s) => (s >= 80 ? 'var(--green)' : s >= 60 ? 'var(--yellow)' : 'var(--red)')

function ScoreRing({ score }) {
  const r = 52; const c = 2 * Math.PI * r
  return (
    <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={`Security score ${score} out of 100`}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--border)" strokeWidth="12" />
      <circle cx="70" cy="70" r={r} fill="none" stroke={colorFor(score)} strokeWidth="12" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 70 70)" style={{ transition: 'stroke-dashoffset .8s' }} />
      <text x="70" y="78" textAnchor="middle" style={{ fontFamily: 'var(--font-display, inherit)', fontWeight: 800, fontSize: 38, fill: 'var(--text-primary)' }}>{score}</text>
      <text x="70" y="98" textAnchor="middle" style={{ fontSize: 11, fill: 'var(--text-muted)' }}>out of 100</text>
    </svg>
  )
}

function History({ items }) {
  if (!items || items.length < 2) return null
  const pts = items.slice(0, 20).reverse()
  const w = 260; const h = 60
  const x = (i) => (pts.length === 1 ? w / 2 : (i / (pts.length - 1)) * (w - 8) + 4)
  const y = (s) => h - 4 - (s / 100) * (h - 8)
  return (
    <div>
      <div className="form-label">Score over the last {pts.length} scans</div>
      <svg width={w} height={h} role="img" aria-label="Score history">
        <polyline fill="none" stroke="var(--accent)" strokeWidth="2.5" points={pts.map((p, i) => `${x(i)},${y(p.score)}`).join(' ')} />
        {pts.map((p, i) => <circle key={p.id} cx={x(i)} cy={y(p.score)} r="3" fill="var(--accent)"><title>{`${p.score} · ${formatDate(p.at)}`}</title></circle>)}
      </svg>
    </div>
  )
}

export default function AuditScanPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, access } = useAuth()
  const allowed = can('node.view')
  const [scan, setScan] = useState(undefined)
  const [hist, setHist] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassed, setShowPassed] = useState(false)

  const load = useCallback(() => Promise.all([api.getLatestScan(), api.getScanHistory()])
    .then(([l, h]) => { setScan(l); setHist(Array.isArray(h) ? h : []) })
    .catch(e => { setScan(null); setError(e.message) }), [])
  useEffect(() => { if (allowed) load() }, [allowed, load])

  const run = async () => {
    setBusy(true); setError('')
    try { setScan(await api.runScan()); setHist(await api.getScanHistory()) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  if (authLoading || (user && !access)) return <Layout title="Security audit" admin><LoadingState /></Layout>
  if (!allowed) return <Layout title="Security audit" admin><NoAccess title="Only owners can run the security audit" /></Layout>
  if (scan === undefined) return <Layout title="Security audit" admin><LoadingState /></Layout>

  const header = (
    <PageHeader title="Security audit" description="Checks this server and every app against a security checklist and tells you what to fix. Read-only: it never changes anything."
      actions={<button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? 'Scanning…' : 'Scan now'}</button>} />
  )
  if (!scan) {
    return (
      <Layout title="Security audit" admin>{header}
        {error && <p className="text-sm" style={{ color: 'var(--red)' }}>{error}</p>}
        <div className="card"><div className="card-body text-sm">No scan yet. Press <strong>Scan now</strong>: it takes a few seconds.</div></div>
      </Layout>
    )
  }

  const problems = scan.results.filter(r => r.status === 'fail' || r.status === 'warn')
  const rest = scan.results.filter(r => r.status === 'pass' || r.status === 'skip')
  const row = (r, i) => (
    <div key={`${r.id}-${r.app || ''}-${i}`} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 'var(--space-3)', padding: 'var(--space-3) 0', borderTop: '1px solid var(--border)' }}>
      <div><Badge variant={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge></div>
      <div style={{ display: 'grid', gap: 4 }}>
        <div className="text-sm"><strong>{r.title}</strong>{r.app && <span className="text-mono text-xs" style={{ marginLeft: 8, padding: '1px 6px', borderRadius: 6, background: 'var(--bg-tertiary)' }}>{r.app}</span>}
          <span className="text-xs text-muted" style={{ marginLeft: 8 }}>{r.category} · {SEV[r.severity]}</span></div>
        <div className="text-xs text-muted">{r.detail}</div>
        {r.fix && <div className="text-xs"><strong>Fix:</strong> <span className="text-mono" style={{ wordBreak: 'break-word' }}>{r.fix}</span></div>}
      </div>
    </div>
  )

  return (
    <Layout title="Security audit" admin>
      {header}
      {error && <p className="text-sm" style={{ color: 'var(--red)' }}>{error}</p>}
      <div className="card" style={{ marginBottom: 'var(--space-4)' }}>
        <div className="card-body" style={{ display: 'flex', gap: 'var(--space-6)', alignItems: 'center', flexWrap: 'wrap' }}>
          <ScoreRing score={scan.score} />
          <div style={{ display: 'grid', gap: 6 }}>
            <div className="text-sm"><strong style={{ color: 'var(--red)' }}>{scan.counts.fail}</strong> failed · <strong style={{ color: 'var(--yellow)' }}>{scan.counts.warn}</strong> warnings · <strong style={{ color: 'var(--green)' }}>{scan.counts.pass}</strong> passed{scan.counts.skip ? <> · {scan.counts.skip} skipped</> : null}</div>
            <div className="text-xs text-muted">Scanned {formatDate(scan.at)}{scan.run_by ? ` by ${scan.run_by}` : ''}</div>
          </div>
          <div style={{ marginLeft: 'auto' }}><History items={hist} /></div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 'var(--space-4)' }}>
        <div className="card-header"><h3 className="card-title">To fix ({problems.length})</h3></div>
        <div className="card-body">{problems.length ? problems.map(row) : <p className="text-sm" style={{ margin: 0 }}>Nothing to fix. 🎉</p>}</div>
      </div>
      <button className="btn btn-ghost btn-sm" onClick={() => setShowPassed(v => !v)}>{showPassed ? 'Hide' : 'Show'} passed and skipped checks ({rest.length})</button>
      {showPassed && <div className="card" style={{ marginTop: 'var(--space-2)' }}><div className="card-body">{rest.map(row)}</div></div>}
    </Layout>
  )
}
