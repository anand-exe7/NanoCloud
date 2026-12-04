// Monitoring: are my apps up, and is the server they run on healthy?
// Data: GET /overview (apps and incidents, filtered by access), GET /monitoring/health (CPU, memory, disk, load,
// containers, deploy counts) and GET /health (uptime, version). Refreshes every 10 seconds; the CPU and memory
// history lines are kept in the page since it was opened.
import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import {
  RefreshCw, Cpu, MemoryStick, HardDrive, Gauge, CircleCheck, TriangleAlert, CircleX, LoaderCircle, Container, Boxes, Siren,
} from 'lucide-react'
import AppShell from '@/components/shell/AppShell'
import { PageHeader, PageLoading, StatusBadge, Empty } from '@/components/shell/parts'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/cn'
import api from '@/lib/api'
import { useGuard } from '@/lib/AuthContext'
import { formatDate, timeAgo } from '@/lib/utils'

const EVERY = 10000
const HISTORY = 60 // samples kept for the history lines (10 minutes at one every 10 s)

// Status of a usage percentage. Always shown as icon + word, never colour alone.
const level = (p) => (p >= 90 ? ['critical', 'text-destructive', '[&>[data-slot=progress-indicator]]:bg-destructive', CircleX]
  : p >= 75 ? ['high', 'text-warning', '[&>[data-slot=progress-indicator]]:bg-warning', TriangleAlert]
    : ['normal', 'text-success', '[&>[data-slot=progress-indicator]]:bg-success', CircleCheck])

const gb = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`
const duration = (s) => {
  s = Math.floor(Number(s) || 0)
  const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60)
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`
}

// One series over time, with a hover readout. Single series: the card title names it, so no legend.
function Sparkline({ points, label }) {
  const [hover, setHover] = useState(null)
  const W = 240; const H = 44
  if (points.length < 2) return <div className="flex h-11 items-center text-xs text-muted-foreground">Collecting history…</div>
  const n = points.length
  const x = (i) => (i / (n - 1)) * W
  const y = (v) => H - 2 - (Math.min(100, Math.max(0, v)) / 100) * (H - 4)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  const area = `${d} L${W},${H} L0,${H} Z`
  const h = hover != null ? points[hover] : null
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-11 w-full overflow-visible" role="img" aria-label={`${label}, last ${points.length} readings`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={e => {
          const r = e.currentTarget.getBoundingClientRect()
          const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1))
          setHover(Math.max(0, Math.min(points.length - 1, i)))
        }}>
        <line x1="0" x2={W} y1={y(75)} y2={y(75)} className="stroke-border" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <path d={area} className="fill-primary/10" />
        <path d={d} className="stroke-primary" fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {h && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="stroke-foreground/30" vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      {h && (
        <div className="pointer-events-none absolute -top-8 rounded-md border bg-card px-2 py-1 text-xs shadow-sm"
          style={{ left: `clamp(0px, calc(${(hover / (n - 1)) * 100}% - 3rem), calc(100% - 6rem))` }}>
          <span className="font-medium tabular-nums">{h.v.toFixed(1)}%</span> <span className="text-muted-foreground">{new Date(h.t).toLocaleTimeString([], { hour12: false })}</span>
        </div>
      )}
    </div>
  )
}

function Meter({ icon: Icon, label, percent, detail, history }) {
  const [word, text, bar, LevelIcon] = level(percent)
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardDescription className="flex items-center gap-2"><Icon className="size-4" /> {label}</CardDescription>
        <CardTitle className="flex items-baseline justify-between font-display text-3xl font-bold tabular-nums">
          {percent.toFixed(0)}%
          <span className={cn('flex items-center gap-1 font-sans text-xs font-medium', text)}><LevelIcon className="size-3.5" /> {word}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 px-5">
        <Progress value={Math.min(100, percent)} className={cn('h-1.5 bg-secondary', bar)} />
        <p className="text-xs text-muted-foreground">{detail}</p>
        {history && <Sparkline points={history} label={label} />}
      </CardContent>
    </Card>
  )
}

const UP = ['up', 'running', 'healthy']
const BUSY = ['deploying', 'degraded', 'rolling out']

export default function MonitoringPage() {
  const { user, loading: authLoading } = useGuard()
  const router = useRouter()
  const [server, setServer] = useState(null)
  const [serverError, setServerError] = useState('')
  const [info, setInfo] = useState({})
  const [overview, setOverview] = useState(null)
  const [updated, setUpdated] = useState(null)
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState({ cpu: [], mem: [] })
  const [, tick] = useState(0)
  const loading = useRef(false)

  const load = useCallback(async () => {
    if (loading.current) return
    loading.current = true; setBusy(true)
    const [s, h, o] = await Promise.all([
      api.getServerMetrics().then(r => { setServerError(''); return r }).catch(e => { setServerError(e.message); return null }),
      api.getHealth().catch(() => ({})),
      api.getOverview().catch(() => null),
    ])
    if (s) {
      setServer(s)
      const t = Date.now()
      setHistory(prev => ({
        cpu: [...prev.cpu, { t, v: s.system.cpu.usage_percent }].slice(-HISTORY),
        mem: [...prev.mem, { t, v: s.system.memory.usage_percent }].slice(-HISTORY),
      }))
    }
    setInfo(h || {}); if (o) setOverview(o)
    setUpdated(Date.now()); setBusy(false); loading.current = false
  }, [])

  useEffect(() => {
    if (authLoading || !user) return undefined
    load()
    const id = setInterval(load, EVERY)
    const t = setInterval(() => tick(n => n + 1), 1000) // keeps "updated Xs ago" honest
    return () => { clearInterval(id); clearInterval(t) }
  }, [user, authLoading, load])

  if (!updated) return <AppShell title="Monitoring"><PageLoading /></AppShell>

  const apps = overview?.apps || []
  const up = apps.filter(a => UP.includes(a.status)).length
  const attention = apps.filter(a => !UP.includes(a.status))
  const incidents = overview?.incidents || []
  const sys = server?.system
  const load1 = sys?.load?.[0] ?? 0
  const deps = server?.deployments
  const rate = deps && deps.success + deps.failed > 0 ? Math.round((deps.success / (deps.success + deps.failed)) * 100) : null
  const containers = server?.containers || []
  const ago = Math.max(0, Math.round((Date.now() - updated) / 1000))

  const verdict = attention.some(a => a.status === 'down' || String(a.status).startsWith('fail'))
    ? ['bad', 'Some apps are down', 'border-destructive/30 bg-destructive/5 text-destructive', CircleX]
    : attention.length
      ? ['warn', `${attention.length} app${attention.length > 1 ? 's need' : ' needs'} attention`, 'border-warning/30 bg-warning-soft text-warning', TriangleAlert]
      : ['ok', apps.length ? 'All apps are up' : 'No apps yet', 'border-success/30 bg-success-soft text-success', CircleCheck]
  const VerdictIcon = verdict[3]

  return (
    <AppShell title="Monitoring">
      <PageHeader
        title="Monitoring"
        description="Your apps and the server they run on. Refreshes every 10 seconds."
        actions={
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-success" /></span>
              Updated {ago < 2 ? 'just now' : `${ago}s ago`}
            </span>
            <Button variant="outline" size="sm" onClick={load} disabled={busy}><RefreshCw className={cn(busy && 'animate-spin')} /> Refresh</Button>
          </div>
        }
      />

      {/* 1. Are my apps up? */}
      <div className={cn('mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border px-5 py-4', verdict[2])}>
        <span className="flex items-center gap-2 font-medium"><VerdictIcon className="size-5" /> {verdict[1]}</span>
        <span className="text-sm text-foreground/70">{up} of {apps.length} up</span>
        <span className="text-sm text-foreground/70">{incidents.length} crash{incidents.length === 1 ? '' : 'es'} in the last 24h</span>
        {deps && <span className="text-sm text-foreground/70">{deps.running} deploy{deps.running === 1 ? '' : 's'} running</span>}
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-5">
        <Card className="gap-0 pb-0 lg:col-span-3">
          <CardHeader className="border-b pb-4">
            <CardTitle>Apps</CardTitle>
            <CardDescription>{attention.length ? 'Apps that need attention are listed first.' : 'Everything you have access to.'}</CardDescription>
          </CardHeader>
          {apps.length === 0 ? <Empty icon={Boxes} title="No apps yet">Import one from GitHub to start monitoring it.</Empty> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">App</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Live</TableHead>
                  <TableHead className="pr-6 text-right">Last deploy</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...attention, ...apps.filter(a => UP.includes(a.status))].map(a => (
                  <TableRow key={a.name} className="cursor-pointer" onClick={() => router.push(`/dashboard/apps/${encodeURIComponent(a.name)}`)}>
                    <TableCell className="pl-6 font-medium">{a.name}</TableCell>
                    <TableCell><StatusBadge status={a.status} /></TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground sm:table-cell">{a.commit || '—'}</TableCell>
                    <TableCell className="pr-6 text-right text-muted-foreground">
                      {a.last_deploy_at ? timeAgo(a.last_deploy_at) : '—'}
                      {a.last_deploy_state && a.last_deploy_state !== 'SUCCESS' && <div className="text-xs">{BUSY.includes(a.status) && a.status === 'deploying' ? 'in progress' : String(a.last_deploy_state).toLowerCase().replace(/_/g, ' ')}</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Crashes, last 24h</CardTitle>
            <CardDescription>Caught by Sentinel, with how it recovered.</CardDescription>
          </CardHeader>
          <CardContent>
            {incidents.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg bg-success-soft px-4 py-3 text-sm text-success"><CircleCheck className="size-4" /> No crashes. All quiet.</div>
            ) : (
              <ul className="divide-y">
                {incidents.map(i => (
                  <li key={i.id}>
                    <Link href={`/dashboard/apps/${encodeURIComponent(i.app)}/autopsy?id=${encodeURIComponent(i.id)}`} className="-mx-2 flex items-center gap-2 rounded-md px-2 py-2.5 hover:bg-muted">
                      <Siren className="size-4 text-destructive" />
                      <span className="font-medium">{i.app}</span>
                      <Badge variant="danger">{String(i.reason).replace('_', ' ')}</Badge>
                      <span className="flex-1" />
                      <span className="text-xs text-muted-foreground">{formatDate(i.at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 2. Is the server healthy? */}
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-lg font-semibold">Server</h2>
        <span className="text-xs text-muted-foreground">
          {info.environment && <>{info.environment} · </>}{info.version && <>Sentinel {info.version} · </>}{sys ? `machine up ${duration(sys.uptime)}` : ''}
        </span>
      </div>
      {!sys ? (
        <Card className="mb-6"><CardContent className="text-sm text-muted-foreground">{serverError || 'Server metrics are not available.'} Only some roles can see server metrics.</CardContent></Card>
      ) : (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Meter icon={Cpu} label="CPU" percent={sys.cpu.usage_percent} detail="Average across all cores" history={history.cpu} />
          <Meter icon={MemoryStick} label="Memory" percent={sys.memory.usage_percent} detail={`${gb(sys.memory.used)} of ${gb(sys.memory.total)} used`} history={history.mem} />
          <Meter icon={HardDrive} label="Disk" percent={server.disk?.use_percent || 0}
            detail={server.disk?.total_kb ? `${gb(server.disk.available_kb * 1024)} free of ${gb(server.disk.total_kb * 1024)}` : 'Not available'} />
          <Card className="gap-3 py-5">
            <CardHeader className="px-5">
              <CardDescription className="flex items-center gap-2"><Gauge className="size-4" /> Load</CardDescription>
              <CardTitle className="font-display text-3xl font-bold tabular-nums">{load1.toFixed(2)}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 px-5 text-xs text-muted-foreground">
              <div className="grid grid-cols-3 gap-2 text-center">
                {['1 min', '5 min', '15 min'].map((l, i) => (
                  <div key={l} className="rounded-md bg-secondary/60 py-1.5">
                    <div className="font-medium text-foreground tabular-nums">{(sys.load?.[i] ?? 0).toFixed(2)}</div>
                    <div>{l}</div>
                  </div>
                ))}
              </div>
              <p>Processes waiting for the CPU. Compare it with the number of cores.</p>
            </CardContent>
          </Card>
        </div>
      )}

      {sys && (
        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="gap-0 pb-0 lg:col-span-3">
            <CardHeader className="border-b pb-4">
              <CardTitle>Containers</CardTitle>
              <CardDescription>What each running container uses right now.</CardDescription>
              <CardAction><Badge variant="secondary">{containers.length} running</Badge></CardAction>
            </CardHeader>
            {containers.length === 0 ? <Empty icon={Container} title="No containers running">Or Docker is not reachable from Sentinel.</Empty> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Container</TableHead>
                    <TableHead className="w-40">CPU</TableHead>
                    <TableHead className="w-40">Memory</TableHead>
                    <TableHead className="hidden pr-6 text-right md:table-cell">Network in / out</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...containers].sort((a, b) => b.cpu_percent - a.cpu_percent).map(c => (
                    <TableRow key={c.name}>
                      <TableCell className="max-w-[14rem] truncate pl-6 font-mono text-xs">{c.name}</TableCell>
                      {[c.cpu_percent, c.mem_percent].map((p, i) => (
                        <TableCell key={i}>
                          <div className="flex items-center gap-2">
                            <Progress value={Math.min(100, p)} className={cn('h-1.5 w-16 bg-secondary', level(p)[2])} />
                            <span className="text-xs tabular-nums">{p.toFixed(1)}%</span>
                          </div>
                          {i === 1 && <div className="mt-0.5 text-[11px] text-muted-foreground">{c.mem_usage}</div>}
                        </TableCell>
                      ))}
                      <TableCell className="hidden pr-6 text-right font-mono text-xs text-muted-foreground md:table-cell">{c.net_io || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Deployments</CardTitle>
              <CardDescription>All time, on this server.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-3xl font-bold tabular-nums">{rate != null ? `${rate}%` : '—'}</span>
                <span className="text-sm text-muted-foreground">succeeded</span>
              </div>
              {rate != null && (
                <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${deps.success} succeeded, ${deps.failed} failed`}>
                  <span className="rounded-l-full bg-success" style={{ width: `${rate}%` }} />
                  <span className="rounded-r-full bg-destructive" style={{ width: `${100 - rate}%` }} />
                </div>
              )}
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {[[CircleCheck, 'Succeeded', deps.success, 'text-success'], [CircleX, 'Failed', deps.failed, 'text-destructive'],
                  [LoaderCircle, 'Running now', deps.running, 'text-warning'], [Boxes, 'Apps', server.apps?.total ?? apps.length, 'text-muted-foreground']].map(([I, l, v, c]) => (
                  <div key={l} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                    <I className={cn('size-4', c)} />
                    <dt className="flex-1 text-muted-foreground">{l}</dt>
                    <dd className="font-medium tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-muted-foreground">Alerts are set per app, in the app&apos;s Settings → Alerts.</p>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  )
}
