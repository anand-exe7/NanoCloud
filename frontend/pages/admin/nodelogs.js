// Server logs (owner only): Sentinel, pipeline, nginx, Docker and container logs of this server in one view.
// Data: GET /nodelogs (filters, live tail with after_id), GET /nodelogs/summary, GET /nodelogs/download, POST /nodelogs/collect.
import { useState, useEffect, useCallback, useRef } from 'react'
import { Download, Search, Radio, Info } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import AdminLayout from '@/components/shell/AppShell'
import { PageHeader, PageLoading, NoAccess, ErrorAlert } from '@/components/shell/parts'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/cn'
import api from '@/lib/api'
import { useAuth, useGuard } from '@/lib/AuthContext'

const SOURCES = [['', 'All'], ['sentinel', 'Sentinel'], ['pipeline', 'Pipeline'], ['nginx', 'nginx'], ['docker', 'Docker'], ['container', 'Containers'], ['process', 'Process']]
const LEVEL = { error: 'text-red-600', warn: 'text-amber-600', info: 'text-muted-foreground' }
const EMPTY = { source: '', level: '', app: '', q: '' }
const ALL = '__all'
const time = (iso) => { try { return new Date(iso).toLocaleString('en-GB', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) } catch { return iso } }

export default function NodeLogsPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, access } = useAuth()
  const allowed = can('node.view')
  const [summary, setSummary] = useState(null)
  const [lines, setLines] = useState(null)
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState(EMPTY)
  const [live, setLive] = useState(false)
  const [more, setMore] = useState(true)
  const [error, setError] = useState('')
  const box = useRef(null)
  const linesRef = useRef([])
  linesRef.current = lines || []

  const scrollDown = () => setTimeout(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, 0)

  const load = useCallback((f) => {
    setError('')
    Promise.all([api.getNodeLogs({ ...f, limit: 300 }), api.getNodeLogSummary()])
      .then(([d, s]) => { const l = (d.lines || []).slice().reverse(); setLines(l); setMore(l.length >= 300); setSummary(s); scrollDown() })
      .catch(e => { setError(e.message); setLines(l => l || []) })
  }, [])
  useEffect(() => { if (allowed) load(filters) }, [allowed, filters, load])

  // Live tail: collect now, then fetch only the lines newer than the last one shown.
  useEffect(() => {
    if (!live || !allowed) return undefined
    let stop = false
    const tick = async () => {
      try {
        await api.collectNodeLogs()
        const last = linesRef.current.length ? linesRef.current[linesRef.current.length - 1].id : 0
        const d = await api.getNodeLogs({ ...filters, after_id: last, limit: 500 })
        if (!stop && d.lines && d.lines.length) { setLines(l => [...(l || []), ...d.lines].slice(-2000)); scrollDown() }
      } catch (e) { if (!stop) setError(e.message) }
    }
    tick()
    const id = setInterval(tick, 4000)
    return () => { stop = true; clearInterval(id) }
  }, [live, allowed, filters])

  const older = async () => {
    if (!lines || !lines.length) return
    const d = await api.getNodeLogs({ ...filters, before_id: lines[0].id, limit: 300 }).catch(e => { setError(e.message); return { lines: [] } })
    const l = (d.lines || []).slice().reverse()
    setMore(l.length >= 300)
    setLines(cur => [...l, ...(cur || [])])
  }

  if (authLoading || (user && !access)) return <AdminLayout title="Server logs"><PageLoading /></AdminLayout>
  if (!allowed) return <AdminLayout title="Server logs"><NoAccess title="Only owners can see the server's logs" /></AdminLayout>
  if (!lines) return <AdminLayout title="Server logs"><PageLoading /></AdminLayout>

  const setFilter = (k) => (v) => setFilters(f => ({ ...f, [k]: v }))
  const download = () => api.download('/nodelogs/download', filters, 'sentinel-node-logs.log').catch(e => setError(e.message))
  const src = summary ? summary.sources : {}
  const count = (id) => { const c = src[id]; return c ? c.error + c.warn + c.info : 0 }
  const errors = (id) => (src[id] ? src[id].error : 0)
  const active = Object.values(filters).some(Boolean)
  const unread = summary?.last_run?.status ? Object.entries(summary.last_run.status).filter(([, s]) => !s.ok) : []

  return (
    <AdminLayout title="Server logs">
      <PageHeader
        title="Server logs"
        description={`Sentinel, deploy pipelines, nginx, Docker and your app containers, in one place. Secrets are masked. Kept ${summary ? summary.retention_days : '—'} days.`}
        actions={<>
          <Button variant={live ? 'default' : 'outline'} onClick={() => setLive(v => !v)} aria-pressed={live}>
            <Radio className={cn(live && 'animate-pulse')} /> {live ? 'Live' : 'Live tail'}
          </Button>
          <Button variant="outline" onClick={download}><Download /> Download</Button>
        </>}
      />

      <Tabs value={filters.source || ALL} onValueChange={v => setFilter('source')(v === ALL ? '' : v)} className="mb-3">
        <TabsList className="h-auto flex-wrap">
          {SOURCES.map(([id, label]) => (
            <TabsTrigger key={id || ALL} value={id || ALL} className="gap-1.5">
              {label}
              {id && <span className="text-xs text-muted-foreground tabular-nums">{count(id)}</span>}
              {id && errors(id) > 0 && <span className="size-1.5 rounded-full bg-destructive" aria-label={`${errors(id)} errors`} />}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <form onSubmit={e => { e.preventDefault(); setFilter('q')(q.trim()) }} className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search, e.g. 502 or oom, press Enter" value={q} maxLength={200} onChange={e => setQ(e.target.value)} />
        </div>
        <Select value={filters.level || ALL} onValueChange={v => setFilter('level')(v === ALL ? '' : v)}>
          <SelectTrigger className="w-full sm:w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any level</SelectItem>
            <SelectItem value="error">Errors</SelectItem>
            <SelectItem value="warn">Warnings</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.app || ALL} onValueChange={v => setFilter('app')(v === ALL ? '' : v)}>
          <SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any app</SelectItem>
            {(summary?.apps || []).map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
        <button type="submit" className="sr-only">Search</button>
        {active && <Button type="button" variant="ghost" onClick={() => { setQ(''); setFilters(EMPTY) }}>Clear</Button>}
      </form>

      <ErrorAlert>{error}</ErrorAlert>
      {unread.length > 0 && (
        <Alert className="mb-4">
          <Info />
          <AlertTitle>{unread.length} source{unread.length === 1 ? '' : 's'} could not be read</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
              {unread.map(([k, s]) => <li key={k}><span className="font-medium">{k.replace('_', ' ')}</span>: {s.reason}</li>)}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <Card className="py-0">
        <div ref={box} role="log" aria-live={live ? 'polite' : 'off'}
          className="h-[62vh] min-h-80 overflow-auto p-4 font-mono text-xs leading-relaxed">
          {more && lines.length > 0 && <Button variant="ghost" size="sm" onClick={older} className="mb-2">Load older lines</Button>}
          {lines.length === 0 && <p className="text-muted-foreground">No lines yet{active ? ' for these filters' : ''}. Lines are collected every 15 seconds.</p>}
          {lines.map(l => (
            <div key={l.id} className="flex gap-3 whitespace-pre-wrap break-words py-px">
              <span className="shrink-0 text-muted-foreground">{time(l.at)}</span>
              <span className={cn('w-10 shrink-0 uppercase', LEVEL[l.level])}>{l.level}</span>
              <span className="shrink-0 text-muted-foreground">{l.source}{l.app ? `/${l.app}` : ''}</span>
              <span className={cn(l.level === 'error' && 'text-red-600')}>{l.message}</span>
            </div>
          ))}
        </div>
      </Card>
    </AdminLayout>
  )
}
