// Main dashboard: everyone sees the apps they can reach; owners also see the security score.
// Data: GET /overview (filtered on the server by the person's access).
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { Plus, Boxes, HeartPulse, Siren, Rocket, ShieldCheck, ArrowRight, ExternalLink } from 'lucide-react'
import AppShell from '@/components/shell/AppShell'
import { PageHeader, PageLoading, ErrorAlert, RoleBadge, StatusBadge, Empty, utc, Github } from '@/components/shell/parts'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/cn'
import api from '@/lib/api'
import { formatDate, timeAgo } from '@/lib/utils'
import { useGuard, useAuth } from '@/lib/AuthContext'

const RESULT = { denied: ['danger', 'denied'], failed: ['warning', 'failed'] }
const scoreTone = (s) => (s >= 80 ? 'text-success' : s >= 60 ? 'text-warning' : 'text-destructive')

function Stat({ icon: Icon, label, value, note, tone, href }) {
  const body = (
    <Card className={cn('h-full gap-3 py-5', href && 'transition-colors hover:border-primary/50')}>
      <CardHeader className="px-5">
        <CardDescription className="flex items-center justify-between">
          {label}
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground"><Icon className="size-4" /></span>
        </CardDescription>
        <CardTitle className={cn('font-display text-3xl font-bold tabular-nums', tone)}>{value ?? '—'}</CardTitle>
      </CardHeader>
      {note && <CardContent className="px-5 text-xs text-muted-foreground">{note}</CardContent>}
    </Card>
  )
  return href ? <Link href={href}>{body}</Link> : body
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

  if (!data) return <AppShell title="Dashboard">{error ? <ErrorAlert>{error}</ErrorAlert> : <PageLoading />}</AppShell>

  const c = data.cards
  const canCreate = can('app.create')
  const r = data.role || role

  return (
    <AppShell title="Dashboard">
      <PageHeader
        title={data.org ? data.org.name : 'Dashboard'}
        description={<span className="inline-flex flex-wrap items-center gap-1.5">You are <RoleBadge role={r} /> {r === 'owner' ? 'and see every app.' : 'and see the apps you have access to.'}</span>}
        actions={canCreate ? <Button onClick={() => router.push('/dashboard/import')}><Plus /> New app</Button> : null}
      />

      <div className={cn('mb-6 grid grid-cols-2 gap-3 sm:gap-4', c.security_score !== null ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
        <Stat icon={Boxes} label="Apps" value={c.apps} href="/dashboard/apps" />
        <Stat icon={HeartPulse} label="Healthy" value={`${c.healthy}/${c.apps}`} tone={c.apps && c.healthy < c.apps ? 'text-warning' : 'text-success'} />
        <Stat icon={Siren} label="Incidents, 24h" value={c.incidents_24h} tone={c.incidents_24h ? 'text-destructive' : undefined} note="Crashes, not drills" />
        <Stat icon={Rocket} label="Deploys today" value={c.deploys_today} />
        {c.security_score !== null && (
          <Stat icon={ShieldCheck} label="Security score" value={c.security_score} tone={scoreTone(c.security_score)} note="Out of 100, last scan" href="/admin/audit-scan" />
        )}
      </div>

      <Card className="mb-6 gap-0 pb-0">
        <CardHeader className="border-b pb-4">
          <CardTitle>Apps</CardTitle>
          <CardDescription>Click an app to see deployments, logs and settings.</CardDescription>
          {data.apps.length > 0 && <CardAction><Button variant="ghost" size="sm" asChild><Link href="/dashboard/apps">View all <ArrowRight /></Link></Button></CardAction>}
        </CardHeader>
        {data.apps.length === 0 ? (
          <Empty icon={Boxes} title="No apps yet"
            action={canCreate ? <Button onClick={() => router.push('/dashboard/import')}><Github /> Import from GitHub</Button> : null}>
            {canCreate ? 'Import a repository from GitHub and Sentinel builds, checks and deploys it.' : 'Ask the owner of your organization for access to an app.'}
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">App</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Version</TableHead>
                <TableHead>Strategy</TableHead>
                <TableHead>Public</TableHead>
                <TableHead className="pr-6 text-right">Last deploy</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.apps.map(a => (
                <TableRow key={a.name} className="cursor-pointer" onClick={() => router.push(`/dashboard/apps/${encodeURIComponent(a.name)}`)}>
                  <TableCell className="pl-6">
                    <div className="font-medium">{a.name}</div>
                    {a.domain && <div className="text-xs text-muted-foreground">{a.domain}</div>}
                  </TableCell>
                  <TableCell><StatusBadge status={a.status} /></TableCell>
                  <TableCell className="font-mono text-xs">{a.version}{a.commit && <span className="text-muted-foreground"> · {a.commit}</span>}</TableCell>
                  <TableCell className="text-muted-foreground capitalize">{a.strategy}</TableCell>
                  <TableCell>
                    {a.public_url
                      ? <a href={a.public_url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Open <ExternalLink className="size-3" /></a>
                      : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="pr-6 text-right text-muted-foreground">{a.last_deploy_at ? timeAgo(a.last_deploy_at) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            {can('trail.view') && <CardAction><Button variant="ghost" size="sm" asChild><Link href="/admin/trail">All activity <ArrowRight /></Link></Button></CardAction>}
          </CardHeader>
          <CardContent>
            {data.activity.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : (
              <ul className="divide-y">
                {data.activity.map(e => (
                  <li key={e.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="font-medium">{e.user}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{e.action}{e.app ? ` · ${e.app}` : ''}</span>
                    {RESULT[e.result] && <Badge variant={RESULT[e.result][0]}>{RESULT[e.result][1]}</Badge>}
                    <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(utc(e.time))}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Incidents, last 24h</CardTitle>
            <CardDescription>Crashes Sentinel caught and how it recovered</CardDescription>
          </CardHeader>
          <CardContent>
            {data.incidents.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg bg-success-soft px-4 py-3 text-sm text-success">
                <HeartPulse className="size-4" /> No crashes in the last 24 hours.
              </div>
            ) : (
              <ul className="divide-y">
                {data.incidents.map(i => (
                  <li key={i.id}>
                    <Link href={`/dashboard/apps/${encodeURIComponent(i.app)}/autopsy?id=${encodeURIComponent(i.id)}`}
                      className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-muted">
                      <Badge variant="danger">{String(i.reason).replace('_', ' ')}</Badge>
                      {i.drill && <Badge variant="info">drill</Badge>}
                      <span className="font-medium">{i.app}</span>
                      <span className="flex-1 truncate text-xs text-muted-foreground">rollback: {i.rollback}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDate(i.at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  )
}
