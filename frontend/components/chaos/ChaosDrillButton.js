// Chaos Drill (add-on 6): kills the app container on purpose and measures how fast it comes back.
//   POST /apps/:repo/chaos { confirm: true } -> { drill_id }, then poll GET /apps/:repo/chaos/:drillId
// The server must have CHAOS_DRILL=1 (the API answers 403 otherwise).
import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { Zap, CircleCheck, Loader2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { StatusBadge, ErrorAlert } from '@/components/shell/parts'
import { cn } from '@/lib/cn'
import api from '@/lib/api'

const DONE = ['recovered', 'not_recovered', 'abandoned']
const POLL_MS = 2000

function Step({ done, label, detail }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {done ? <CircleCheck className="size-4 text-success" /> : <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      <span className={cn('font-medium', !done && 'text-muted-foreground')}>{label}</span>
      {detail && <span className="text-muted-foreground">{detail}</span>}
    </li>
  )
}

export default function ChaosDrillButton({ repoName }) {
  const [open, setOpen] = useState(false)
  const [drill, setDrill] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const poll = (id) => {
    api.getChaosDrill(repoName, id)
      .then(d => { setDrill(d); if (!DONE.includes(d.status)) timer.current = setTimeout(() => poll(id), POLL_MS) })
      .catch(e => setError(e.message))
  }

  const start = async () => {
    setBusy(true); setError('')
    try {
      const r = await api.startChaosDrill(repoName)
      setDrill({ drill_id: r.drill_id, status: r.status })
      poll(r.drill_id)
    } catch (e) {
      setError(e.status === 403 ? 'Chaos drills are switched off on this server. The administrator can turn them on with CHAOS_DRILL=1.' : e.message)
    } finally { setBusy(false); setOpen(false) }
  }

  const running = drill && !DONE.includes(drill.status)
  const s = drill?.status

  return (
    <Card>
      <CardHeader>
        <CardTitle>Test recovery</CardTitle>
        <CardDescription>Kills the running app on purpose and measures how long until it is back. Find out whether recovery works before a real crash does.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <ErrorAlert className="mb-0">{error}</ErrorAlert>
        {drill && (
          <div className="grid gap-3 rounded-lg border bg-muted/40 p-4">
            <div className="flex items-center gap-2"><Badge variant="info">drill</Badge><StatusBadge status={s} /></div>
            <ul className="grid gap-1.5">
              <Step done label="Killed" detail="the container was stopped" />
              <Step done={drill.detection_seconds != null || ['down', 'recovered', 'not_recovered'].includes(s)} label="Detected" detail={drill.detection_seconds != null ? `after ${drill.detection_seconds}s` : ''} />
              <Step done={s === 'recovered'} label="Recovered" detail={drill.recovery_seconds != null ? `after ${drill.recovery_seconds}s` : ''} />
            </ul>
            {s === 'recovered' && (
              <p className="text-sm">Recovery took <strong>{drill.recovery_seconds}s</strong>.{drill.rolled_back ? ' It came back on its previous version, because recovery works by rolling back.' : ' It came back on the same version.'}</p>
            )}
            {s === 'not_recovered' && (
              <p className="text-sm text-destructive">Nothing brought the app back in time{drill.restored_by_sentinel ? ', so Sentinel started it again to finish the drill' : ''}. The app does not recover on its own: this is the thing to fix.</p>
            )}
            {s === 'abandoned' && <p className="text-sm text-muted-foreground">{drill.error || 'The drill could not finish.'}</p>}
            {drill.autopsy_id && (
              <Link href={`/dashboard/apps/${encodeURIComponent(repoName)}/autopsy?id=${encodeURIComponent(drill.autopsy_id)}`} className="text-sm font-medium text-primary hover:underline">See the autopsy of this drill</Link>
            )}
          </div>
        )}
      </CardContent>
      <CardFooter>
        <Button variant="outline" onClick={() => setOpen(true)} disabled={busy || running}><Zap /> {running ? 'Drill running…' : 'Start drill'}</Button>
      </CardFooter>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Kill {repoName} on purpose?</AlertDialogTitle>
            <AlertDialogDescription>
              The app is down until it recovers, which can take a few minutes, and real users will see errors. If it recovers by rolling back, it runs its previous version afterwards. Alerts from the drill are labelled DRILL.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={e => { e.preventDefault(); start() }} disabled={busy}>{busy ? 'Starting…' : 'Kill it and measure'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
