// Activity Trail (owner only): who did what, to which app, from which IP, allowed or denied.
// Data: GET /trail (filters), GET /trail/export (CSV / JSON), GET /audit-log/verify (log integrity).
import { useState, useEffect, useCallback, Fragment } from 'react'
import Layout from '../../components/Layout'
import { Badge, PageHeader, NoAccess, LoadingState } from '../../components/ui'
import api from '../../lib/api'
import { useAuth, useGuard } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const PAGE = 50
const RESULT_VARIANT = { success: 'success', denied: 'error', failed: 'warning' }
const RESULT_LABEL = { success: 'Allowed', denied: 'Denied', failed: 'Failed' }
const EMPTY = { user: '', app: '', result: '', action: '', ip: '', from: '', to: '' }

// Server times are UTC without a zone ("2026-12-04 21:31:05"): mark them as UTC before formatting.
const when = (t) => (t ? formatDate(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t.replace(' ', 'T')}Z`) : '')

function Integrity() {
  const [res, setRes] = useState(null)
  useEffect(() => { api.verifyAuditLog().then(setRes).catch(() => setRes(null)) }, [])
  if (!res) return null
  if (res.enabled === false) return <Badge variant="neutral">Tamper check off (AUDIT_CHAIN=1 turns it on)</Badge>
  if (res.intact) return <Badge variant="success">Log intact · {res.checked} entries checked</Badge>
  return <Badge variant="error">{res.first_broken_id != null ? `Tampered at entry #${res.first_broken_id}` : 'Entries missing'}</Badge>
}

export default function AdminTrailPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, access } = useAuth()
  const [data, setData] = useState(null)
  const [offset, setOffset] = useState(0)
  const [form, setForm] = useState(EMPTY)
  const [filters, setFilters] = useState(EMPTY)
  const [open, setOpen] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const allowed = can('trail.view')

  const load = useCallback((off, f) => {
    setError('')
    api.getTrail({ ...f, limit: PAGE, offset: off })
      .then(d => setData(d && Array.isArray(d.entries) ? d : { entries: [], total: 0, choices: {} }))
      .catch(e => { setData(d => d || { entries: [], total: 0, choices: {} }); setError(e.message) })
  }, [])

  useEffect(() => { if (allowed) load(offset, filters) }, [allowed, offset, filters, load])

  if (authLoading || (user && !access)) return <Layout title="Activity Trail" admin><LoadingState /></Layout>
  if (!allowed) return <Layout title="Activity Trail" admin><NoAccess title="Only owners can see the activity trail" /></Layout>
  if (data === null) return <Layout title="Activity Trail" admin><LoadingState /></Layout>

  const { entries, total, choices = {} } = data
  const last = Math.min(offset + entries.length, total)
  const active = Object.values(filters).some(Boolean)
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const apply = (e) => { e.preventDefault(); setOffset(0); setOpen(null); setFilters({ ...form }) }
  const clear = () => { setForm(EMPTY); setOffset(0); setOpen(null); setFilters(EMPTY) }
  const download = async (format) => {
    setBusy(format); setError('')
    try { await api.exportTrail(filters, format) } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  return (
    <Layout title="Activity Trail" admin>
      <PageHeader
        title="Activity Trail"
        description="Every change and every refused request: who, what, which app, from which IP."
        actions={
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <button className="btn btn-outline" onClick={() => download('csv')} disabled={!!busy}>{busy === 'csv' ? 'Exporting…' : 'Export CSV'}</button>
            <button className="btn btn-outline" onClick={() => download('json')} disabled={!!busy}>{busy === 'json' ? 'Exporting…' : 'Export JSON'}</button>
          </div>
        }
      />
      <div style={{ marginBottom: 'var(--space-4)' }}><Integrity /></div>

      <form onSubmit={apply} className="card" style={{ marginBottom: 'var(--space-4)' }}>
        <div className="card-body" style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', alignItems: 'end' }}>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">Who</span>
            <select className="form-input" value={form.user} onChange={set('user')}>
              <option value="">Anyone</option>
              {(choices.users || []).map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">App</span>
            <select className="form-input" value={form.app} onChange={set('app')}>
              <option value="">Any app</option>
              {(choices.apps || []).map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">Result</span>
            <select className="form-input" value={form.result} onChange={set('result')}>
              <option value="">Any result</option>
              <option value="success">Allowed</option>
              <option value="denied">Denied</option>
              <option value="failed">Failed</option>
            </select>
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">Action contains</span>
            <input className="form-input" value={form.action} onChange={set('action')} placeholder="e.g. env, login, key" maxLength={100} />
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">IP</span>
            <input className="form-input text-mono" value={form.ip} onChange={set('ip')} placeholder="203.0.113.9" maxLength={64} />
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">From (UTC)</span>
            <input className="form-input" type="date" value={form.from} onChange={set('from')} />
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">To (UTC)</span>
            <input className="form-input" type="date" value={form.to} onChange={set('to')} />
          </label>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button type="submit" className="btn btn-primary">Apply</button>
            {active && <button type="button" className="btn btn-ghost" onClick={clear}>Clear</button>}
          </div>
        </div>
      </form>

      {error && <p className="text-sm" role="alert" style={{ color: 'var(--red)' }}>{error}</p>}

      {entries.length === 0 ? (
        <div className="card"><div className="card-body"><p className="text-muted" style={{ margin: 0 }}>{active ? 'Nothing matches these filters.' : 'Nothing recorded yet.'}</p></div></div>
      ) : (
        <>
          <p className="text-sm text-muted" style={{ margin: '0 0 var(--space-3)' }}>
            Showing {offset + 1}–{last} of {total}{active ? ' matching' : ''} · click a row for details
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Time</th><th>Who</th><th>Action</th><th>App</th><th>Result</th><th>IP</th></tr>
              </thead>
              <tbody>
                {entries.map(e => (
                  <Fragment key={e.id}>
                    <tr onClick={() => setOpen(open === e.id ? null : e.id)} style={{ cursor: 'pointer' }} aria-expanded={open === e.id}>
                      <td className="text-xs" style={{ whiteSpace: 'nowrap' }}>{when(e.time)}</td>
                      <td><strong>{e.user}</strong></td>
                      <td className="text-mono text-xs">{e.action}</td>
                      <td>{e.app || <span className="text-muted">—</span>}</td>
                      <td><Badge variant={RESULT_VARIANT[e.result] || 'neutral'}>{RESULT_LABEL[e.result] || e.result}</Badge></td>
                      <td className="text-mono text-xs">{e.ip || <span className="text-muted">—</span>}</td>
                    </tr>
                    {open === e.id && (
                      <tr>
                        <td colSpan={6} style={{ background: 'var(--bg-secondary)' }}>
                          <div className="text-xs" style={{ display: 'grid', gap: 4 }}>
                            <div><span className="text-muted">Entry</span> #{e.id} · <span className="text-muted">UTC</span> {e.time}</div>
                            {e.user_agent && <div><span className="text-muted">Browser / client</span> <span className="text-mono">{e.user_agent}</span></div>}
                            {e.details && <pre className="text-mono" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{JSON.stringify(e.details, null, 2)}</pre>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end', marginTop: 'var(--space-3)' }}>
            <button className="btn btn-outline" disabled={offset === 0} onClick={() => setOffset(Math.max(offset - PAGE, 0))}>Newer</button>
            <button className="btn btn-outline" disabled={last >= total} onClick={() => setOffset(offset + PAGE)}>Older</button>
          </div>
        </>
      )}
    </Layout>
  )
}
