// Activity Trail (owner only): who did what, to which app, from which IP, allowed or denied. Data: GET /trail.
import { useState, useEffect, useCallback } from 'react'
import Layout from '../../components/Layout'
import { Badge, PageHeader, NoAccess, LoadingState } from '../../components/ui'
import api from '../../lib/api'
import { useAuth, useGuard } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const PAGE = 50
const RESULT_VARIANT = { success: 'success', denied: 'error', failed: 'warning' }
const RESULT_LABEL = { success: 'Allowed', denied: 'Denied', failed: 'Failed' }

// Server times are UTC without a zone ("2026-12-04 21:31:05"): mark them as UTC before formatting.
const when = (t) => (t ? formatDate(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t.replace(' ', 'T')}Z`) : '')

export default function AdminTrailPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, access } = useAuth()
  const [data, setData] = useState(null)
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState('')

  const allowed = can('trail.view')

  const load = useCallback((off) => {
    setError('')
    api.getTrail({ limit: PAGE, offset: off })
      .then(d => setData(d && Array.isArray(d.entries) ? d : { entries: [], total: 0 }))
      .catch(e => { setData({ entries: [], total: 0 }); setError(e.message) })
  }, [])

  useEffect(() => { if (allowed) load(offset) }, [allowed, offset, load])

  if (authLoading || (user && !access)) return <Layout title="Activity Trail" admin><LoadingState /></Layout>
  if (!allowed) return <Layout title="Activity Trail" admin><NoAccess title="Only owners can see the activity trail" /></Layout>
  if (data === null) return <Layout title="Activity Trail" admin><LoadingState /></Layout>

  const { entries, total } = data
  const denied = entries.filter(e => e.result === 'denied').length
  const last = Math.min(offset + entries.length, total)

  return (
    <Layout title="Activity Trail" admin>
      <PageHeader
        title="Activity Trail"
        description="Every change and every refused request: who, what, which app, from which IP."
        actions={<button className="btn btn-outline" onClick={() => load(offset)}>Refresh</button>}
      />

      {error && <p className="text-sm" role="alert" style={{ color: 'var(--red)' }}>{error}</p>}

      {entries.length === 0 ? (
        <div className="card"><div className="card-body"><p className="text-muted" style={{ margin: 0 }}>Nothing recorded yet.</p></div></div>
      ) : (
        <>
          <p className="text-sm text-muted" style={{ margin: '0 0 var(--space-3)' }}>
            Showing {offset + 1}–{last} of {total}{denied > 0 && <> · <strong style={{ color: 'var(--red)' }}>{denied} denied</strong> on this page</>}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Time</th><th>Who</th><th>Action</th><th>App</th><th>Result</th><th>IP</th></tr>
              </thead>
              <tbody>
                {entries.map(e => (
                  <tr key={e.id}>
                    <td className="text-xs" style={{ whiteSpace: 'nowrap' }}>{when(e.time)}</td>
                    <td><strong>{e.user}</strong></td>
                    <td className="text-mono text-xs">{e.action}</td>
                    <td>{e.app || <span className="text-muted">—</span>}</td>
                    <td><Badge variant={RESULT_VARIANT[e.result] || 'neutral'}>{RESULT_LABEL[e.result] || e.result}</Badge></td>
                    <td className="text-mono text-xs">{e.ip || <span className="text-muted">—</span>}</td>
                  </tr>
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
