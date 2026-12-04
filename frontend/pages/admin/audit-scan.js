// Security audit scan (owner only): score, failed checks with fix steps, history. Data: /audit-scan, /latest, /history.
import { useState, useEffect, useCallback } from 'react'
import { ScanSearch, ChevronDown } from 'lucide-react'
import AdminLayout from '@/components/shell/AppShell'
import { PageHeader, PageLoading, NoAccess, ErrorAlert } from '@/components/shell/parts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/cn'
import api from '@/lib/api'
import { useAuth, useGuard } from '@/lib/AuthContext'
import { formatDate } from '@/lib/utils'

const STATUS = { fail: ['Fail', 'destructive'], warn: ['Warning', 'outline'], pass: ['Pass', 'secondary'], skip: ['Skipped', 'secondary'] }
const SEV = { high: 'High', medium: 'Medium', low: 'Low' }
const scoreClass = (s) => (s >= 80 ? 'text-emerald-600' : s >= 60 ? 'text-amber-600' : 'text-destructive')

function Check({ r }) {
  const [label, variant] = STATUS[r.status]
  return (
    <li className="grid grid-cols-[5.5rem_1fr] gap-3 py-3 first:pt-0 last:pb-0">
      <div><Badge variant={variant}>{label}</Badge></div>
      <div className="space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{r.title}</span>
          {r.app && <Badge variant="outline" className="font-mono">{r.app}</Badge>}
          <span className="text-xs text-muted-foreground">{r.category} · {SEV[r.severity]}</span>
        </div>
        <p className="text-muted-foreground">{r.detail}</p>
        {r.fix && <p><span className="font-medium">Fix:</span> <code className="font-mono text-xs break-words">{r.fix}</code></p>}
      </div>
    </li>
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

  if (authLoading || (user && !access)) return <AdminLayout title="Security audit"><PageLoading /></AdminLayout>
  if (!allowed) return <AdminLayout title="Security audit"><NoAccess title="Only owners can run the security audit" /></AdminLayout>
  if (scan === undefined) return <AdminLayout title="Security audit"><PageLoading /></AdminLayout>

  const header = (
    <PageHeader title="Security audit" description="Checks this server and every app against a security checklist. Read-only: it never changes anything."
      actions={<Button onClick={run} disabled={busy}><ScanSearch /> {busy ? 'Scanning…' : 'Scan now'}</Button>} />
  )
  if (!scan) {
    return (
      <AdminLayout title="Security audit">{header}
        <ErrorAlert>{error}</ErrorAlert>
        <Card><CardContent className="text-sm text-muted-foreground">No scan yet. Press Scan now; it takes a few seconds.</CardContent></Card>
      </AdminLayout>
    )
  }

  const problems = scan.results.filter(r => r.status === 'fail' || r.status === 'warn')
  const rest = scan.results.filter(r => r.status === 'pass' || r.status === 'skip')
  const prev = hist.length > 1 ? hist[1].score : null
  const diff = prev != null ? scan.score - prev : null

  return (
    <AdminLayout title="Security audit">
      {header}
      <ErrorAlert>{error}</ErrorAlert>

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Card className="gap-1">
          <CardHeader>
            <CardDescription>Score</CardDescription>
            <CardTitle className={cn('text-3xl tabular-nums', scoreClass(scan.score))}>
              {scan.score}<span className="text-base font-normal text-muted-foreground"> / 100</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {diff != null && diff !== 0 ? `${diff > 0 ? '+' : ''}${diff} since last scan` : `Scanned ${formatDate(scan.at)}`}
          </CardContent>
        </Card>
        <Card className="gap-1"><CardHeader><CardDescription>Failed</CardDescription><CardTitle className="text-3xl tabular-nums">{scan.counts.fail}</CardTitle></CardHeader></Card>
        <Card className="gap-1"><CardHeader><CardDescription>Warnings</CardDescription><CardTitle className="text-3xl tabular-nums">{scan.counts.warn}</CardTitle></CardHeader></Card>
        <Card className="gap-1"><CardHeader><CardDescription>Passed</CardDescription><CardTitle className="text-3xl tabular-nums">{scan.counts.pass}</CardTitle></CardHeader></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>To fix</CardTitle>
          <CardDescription>Scanned {formatDate(scan.at)}{scan.run_by ? ` by ${scan.run_by}` : ''}</CardDescription>
        </CardHeader>
        <CardContent>
          {problems.length ? <ul className="divide-y">{problems.map((r, i) => <Check key={`${r.id}-${r.app || ''}-${i}`} r={r} />)}</ul>
            : <p className="text-sm text-muted-foreground">Nothing to fix.</p>}
        </CardContent>
      </Card>

      {rest.length > 0 && (
        <>
          <Button variant="ghost" size="sm" className="mt-4" onClick={() => setShowPassed(v => !v)}>
            <ChevronDown className={cn('transition-transform', showPassed && 'rotate-180')} />
            {showPassed ? 'Hide' : 'Show'} passed and skipped ({rest.length})
          </Button>
          {showPassed && (
            <Card className="mt-2">
              <CardContent><ul className="divide-y">{rest.map((r, i) => <Check key={`${r.id}-${r.app || ''}-${i}`} r={r} />)}</ul></CardContent>
            </Card>
          )}
        </>
      )}
    </AdminLayout>
  )
}
