// Admin dashboard (owner): members, keys, activity trail, node logs, security audit and public tunnels at a glance.
// Data: GET /overview/admin, GET /health.
import { useState, useEffect } from 'react'
import Link from 'next/link'
import Layout from '../../components/Layout'
import { PageHeader, Badge, StatusBadge, NoAccess, LoadingState } from '../../components/ui'
import api from '../../lib/api'
import { useGuard, useAuth } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const scoreColor = (s) => (s >= 80 ? 'var(--green)' : s >= 60 ? 'var(--yellow)' : 'var(--red)')

function Tile({ href, title, value, color, lines, alert }) {
  return (
    <Link href={href} className="card" style={{ display: 'block', textDecoration: 'none', color: 'inherit', borderColor: alert ? 'var(--red)' : undefined }}>
      <div className="card-body" style={{ display: 'grid', gap: 6 }}>
        <div className="metric-label">{title}</div>
        <div className="metric-value" style={color ? { color } : undefined}>{value}</div>
        {lines.filter(Boolean).map((l, i) => <div key={i} className="text-xs text-muted">{l}</div>)}
        <div className="text-xs" style={{ color: 'var(--accent)', marginTop: 4 }}>Open →</div>
      </div>
    </Link>
  )
}

export default function AdminDashboardPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, access } = useAuth()
  const allowed = can('trail.view')
  const [data, setData] = useState(null)
  const [health, setHealth] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    if (!allowed) return
    Promise.all([api.getAdminOverview(), api.getHealth().catch(() => ({}))])
      .then(([d, h]) => { setData(d); setHealth(h || {}) })
      .catch(e => setError(e.message))
  }, [allowed])

  if (authLoading || (user && !access)) return <Layout title="Admin" admin><LoadingState /></Layout>
  if (!allowed) return <Layout title="Admin" admin><NoAccess title="Only owners can open the admin console" /></Layout>
  if (!data) return <Layout title="Admin" admin>{error ? <p className="text-sm" style={{ color: 'var(--red)' }}>{error}</p> : <LoadingState />}</Layout>

  const m = data.members; const k = data.keys; const s = data.security_scan
  return (
    <Layout title="Admin Console" admin>
      <PageHeader title="Admin console" description={`${data.org ? data.org.name : 'Your organization'} · ${data.apps} app${data.apps === 1 ? '' : 's'} on this server`}
        actions={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><span className="text-xs text-muted">Server</span><StatusBadge status={health.status || 'unknown'} /></span>} />

      <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <Tile href="/admin/audit-scan" title="Security score" value={s ? s.score : '—'} color={s ? scoreColor(s.score) : undefined} alert={s && s.score < 60}
          lines={s ? [`${s.fail} failed · ${s.warn} warnings`, `Scanned ${formatDate(s.at)}`, ...s.top.map(x => `✕ ${x.title}${x.app ? ` (${x.app})` : ''}`)] : ['No scan yet: run one']} />
        <Tile href="/admin/members" title="Members" value={m.total}
          lines={[`${m.by_role.owner || 0} owner · ${m.by_role.developer || 0} developer · ${m.by_role.viewer || 0} viewer`, m.invites_pending ? `${m.invites_pending} invite link(s) waiting` : null]} />
        <Tile href="/admin/keys" title="Master key" value={k ? `v${k.active_version}` : '—'} alert={k && k.rotation_due} color={k && k.rotation_due ? 'var(--red)' : undefined}
          lines={k ? [`${k.age_days} days old${k.rotation_due ? ' · rotation due' : ''}`, `${k.secrets} secrets protected`] : ['Keyring not readable']} />
        <Tile href="/admin/trail" title="Activity (24h)" value={data.trail.total_24h} alert={data.trail.denied_24h > 0}
          lines={[data.trail.denied_24h ? `${data.trail.denied_24h} refused attempt(s)` : 'No refused attempts', data.trail.chain ? 'Tamper check on' : 'Tamper check off (AUDIT_CHAIN=1)']} />
        <Tile href="/admin/nodelogs" title="Server errors (24h)" value={data.node_logs ? data.node_logs.errors_24h : '—'} color={data.node_logs && data.node_logs.errors_24h ? 'var(--red)' : undefined}
          lines={[data.node_logs && data.node_logs.last_run ? `Collected ${formatDate(data.node_logs.last_run)}` : 'Collector not run yet']} />
        <Tile href="/dashboard/apps" title="Public tunnels" value={data.tunnels.public_apps.length}
          lines={data.tunnels.public_apps.length ? data.tunnels.public_apps.map(a => `↗ ${a}`) : ['No app is public through a tunnel']} />
      </div>
      {s && s.fail > 0 && (
        <p className="text-sm" style={{ marginTop: 'var(--space-4)' }}><Badge variant="error">{s.fail} to fix</Badge> <Link href="/admin/audit-scan">See what to fix in the security audit →</Link></p>
      )}
    </Layout>
  )
}
