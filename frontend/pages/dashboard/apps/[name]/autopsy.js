// Crash autopsy page. /dashboard/apps/<app>/autopsy?id=<autopsyId> shows one autopsy (the link in crash alerts);
// without ?id it lists the autopsies of the app, newest first.
import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Layout from '../../../../components/Layout'
import { Card, PageHeader, Badge, LoadingState } from '../../../../components/ui'
import AutopsyTimeline from '../../../../components/autopsy/AutopsyTimeline'
import api from '../../../../lib/api'
import { useGuard } from '../../../../lib/AuthContext'
import { formatDate } from '../../../../lib/utils'

export default function AutopsyPage() {
  useGuard()
  const router = useRouter()
  const name = router.isReady && router.query.name ? decodeURIComponent(router.query.name) : ''
  const id = router.isReady ? router.query.id : null
  const [autopsy, setAutopsy] = useState(null)
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!router.isReady || !name) return
    setLoading(true); setError('')
    const req = id
      ? api.getAutopsy(id).then(a => setAutopsy(a))
      : api.listAutopsies(name).then(l => setList(Array.isArray(l) ? l : []))
    req.catch(e => setError(e.status === 404 ? 'This autopsy was not found, or you do not have access to it.' : e.message)).finally(() => setLoading(false))
  }, [router.isReady, name, id])

  const back = <Link href={`/dashboard/apps/${encodeURIComponent(name)}?tab=autopsies`} className="btn btn-ghost btn-sm">Back to {name || 'app'}</Link>

  if (!router.isReady || loading) return <Layout title="Autopsy"><LoadingState /></Layout>

  return (
    <Layout title="Crash autopsy">
      <PageHeader title={id ? 'Crash autopsy' : `${name} — autopsies`} description="What happened, what changed, and how Sentinel recovered">{back}</PageHeader>
      {error && <Card><p className="text-muted">{error}</p></Card>}
      {id && autopsy && <AutopsyTimeline autopsy={autopsy} onChange={setAutopsy} />}
      {!id && !error && (
        <Card title="Autopsies">
          {list.length === 0 ? <p className="text-muted">No crashes recorded for this app.</p> : list.map(a => (
            <Link key={a.id} href={`/dashboard/apps/${encodeURIComponent(name)}/autopsy?id=${encodeURIComponent(a.id)}`} className="app-card" style={{ marginBottom: 'var(--space-2)' }}>
              <div className="app-card-info" style={{ flex: 1 }}>
                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
                  <Badge variant="danger">{String(a.reason).replace('_', ' ')}</Badge>
                  {a.drill && <Badge variant="info">DRILL</Badge>}
                  <Badge variant={a.rollback_status === 'success' ? 'success' : 'default'}>rollback: {a.rollback_status}</Badge>
                </div>
                <div className="text-xs text-muted">{a.detected_at ? formatDate(a.detected_at) : ''}</div>
              </div>
            </Link>
          ))}
        </Card>
      )}
    </Layout>
  )
}
