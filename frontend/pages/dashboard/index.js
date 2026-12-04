// Main dashboard: everyone sees the apps they can reach; owners also see the security score.
// Data: GET /overview (filtered on the server by the person's access).
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import Layout from '../../components/Layout'
import { Card, PageHeader, Badge, RoleBadge, LoadingState } from '../../components/ui'
import api from '../../lib/api'
import { formatDate, timeAgo } from '../../lib/utils'
import { useGuard, useAuth } from '../../lib/AuthContext'

const STATUS = {
  up: ['success', '● up'], 'rolling out': ['info', '◐ rolling out'], deploying: ['warning', '▲ deploying'], degraded: ['warning', '▲ degraded'],
  down: ['error', '✕ down'], quarantined: ['error', '⛔ quarantined'], 'not deployed': ['neutral', '○ not deployed'],
}
const RESULT = { success: ['success', 'ok'], denied: ['error', 'denied'], failed: ['warning', 'failed'] }
const utc = (t) => (t && !/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? `${t.replace(' ', 'T')}Z` : t)
const scoreColor = (s) => (s >= 80 ? 'var(--green)' : s >= 60 ? 'var(--yellow)' : 'var(--red)')

function Stat({ label, value, sub, color, href }) {
  const body = (
    <div className="metric-card" style={{ height: '100%' }}>
      <div className="metric-label">{label}</div>
      <div className="metric-value" style={color ? { color } : undefined}>{value ?? '-'}</div>
      {sub && <div className="metric-sub text-muted text-xs">{sub}</div>}
    </div>
  )
  return href ? <Link href={href} style={{ textDecoration: 'none', color: 'inherit' }}>{body}</Link> : body
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, role } = useAuth()
  const router = useRouter()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (authLoading || !user) return undefined
    const load = () => api.getOverview().then(d => { setData(d); setError('') }).catch(e => setError(e.message))
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [user, authLoading])

  if (!data) return <Layout title="Dashboard">{error ? <p className="text-sm" style={{ color: 'var(--red)' }}>{error}</p> : <LoadingState />}</Layout>

  const c = data.cards
  return (
    <Layout title="Dashboard">
      <PageHeader
        title={data.org ? data.org.name : 'Dashboard'}
        description={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>You are <RoleBadge role={data.role || role} /> {data.role === 'owner' ? 'and see every app.' : 'and see the apps you have access to.'}</span>}
        actions={can('app.create') ? <button className="btn btn-primary" onClick={() => router.push('/dashboard/create')}>+ New app</button> : null}
      />

      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginBottom: 'var(--space-4)' }}>
        <Stat label="Apps" value={c.apps} href="/dashboard/apps" />
        <Stat label="Healthy" value={`${c.healthy}/${c.apps}`} color={c.apps && c.healthy < c.apps ? 'var(--yellow)' : 'var(--green)'} />
        <Stat label="Incidents 24h" value={c.incidents_24h} color={c.incidents_24h ? 'var(--red)' : undefined} sub="crashes, not drills" />
        <Stat label="Deploys today" value={c.deploys_today} />
        {c.security_score !== null && <Stat label="Security score" value={c.security_score} color={scoreColor(c.security_score)} sub="out of 100 · last scan" href="/admin/audit-scan" />}
      </div>

      <Card title="Apps">
        {data.apps.length === 0 ? (
          <p className="text-muted" style={{ margin: 0 }}>{can('app.create') ? 'No apps yet. Import one from GitHub to get started.' : 'You have no apps yet. Ask the owner of your organization for access.'}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>App</th><th>Status</th><th>Version</th><th>Strategy</th><th>Public</th><th>Last deploy</th></tr></thead>
              <tbody>
                {data.apps.map(a => {
                  const [variant, label] = STATUS[a.status] || ['neutral', a.status]
                  return (
                    <tr key={a.name} onClick={() => router.push(`/dashboard/apps/${encodeURIComponent(a.name)}`)} style={{ cursor: 'pointer' }}>
                      <td><strong>{a.name}</strong>{a.domain && <div className="text-xs text-muted">{a.domain}</div>}</td>
                      <td><Badge variant={variant}>{label}</Badge></td>
                      <td className="text-mono text-xs">{a.version}{a.commit && <span className="text-muted"> · {a.commit}</span>}</td>
                      <td className="text-xs">{a.strategy}</td>
                      <td>{a.public_url ? <a href={a.public_url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="text-xs">↗ public</a> : <span className="text-muted">—</span>}</td>
                      <td className="text-xs">{a.last_deploy_at ? timeAgo(a.last_deploy_at) : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <Card title="Recent activity">
          {data.activity.length === 0 ? <p className="text-muted" style={{ margin: 0 }}>Nothing yet.</p> : data.activity.map(e => (
            <div key={e.id} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'baseline', padding: '6px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
              <strong className="text-sm">{e.user}</strong>
              <span className="text-mono text-xs" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.action}{e.app ? ` · ${e.app}` : ''}</span>
              {e.result !== 'success' && <Badge variant={(RESULT[e.result] || RESULT.failed)[0]}>{(RESULT[e.result] || RESULT.failed)[1]}</Badge>}
              <span className="text-xs text-muted">{timeAgo(utc(e.time))}</span>
            </div>
          ))}
          {can('trail.view') && <Link href="/admin/trail" className="text-xs">Open the full activity trail →</Link>}
        </Card>
        <Card title="Incidents (24h)">
          {data.incidents.length === 0 ? <p className="text-muted" style={{ margin: 0 }}>No crashes in the last 24 hours.</p> : data.incidents.map(i => (
            <Link key={i.id} href={`/dashboard/apps/${encodeURIComponent(i.app)}/autopsy?id=${encodeURIComponent(i.id)}`} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--border)', color: 'inherit', textDecoration: 'none', flexWrap: 'wrap' }}>
              <Badge variant="error">{String(i.reason).replace('_', ' ')}</Badge>
              {i.drill && <Badge variant="info">DRILL</Badge>}
              <strong className="text-sm">{i.app}</strong>
              <span className="text-xs text-muted" style={{ flex: 1 }}>rollback: {i.rollback}</span>
              <span className="text-xs text-muted">{formatDate(i.at)}</span>
            </Link>
          ))}
        </Card>
      </div>
    </Layout>
  )
}
