// Live runtime logs of the running app: the last lines (GET /apps/:repo/logs), then a live stream
// (GET /apps/:repo/logs/stream, Server-Sent Events). The server already redacts secrets from these lines.
import { useState, useEffect, useRef } from 'react'
import { Pause, Play, Eraser } from 'lucide-react'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { StatusBadge, LogBox } from '@/components/shell/parts'
import api from '@/lib/api'

const MAX_LINES = 1000

export default function LogsTab({ repoName }) {
  const [lines, setLines] = useState([])
  const [live, setLive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [error, setError] = useState('')
  const pausedRef = useRef(false)
  pausedRef.current = paused
  const box = useRef(null)

  useEffect(() => {
    if (!repoName) return undefined
    let es = null
    let cancelled = false
    setLines([]); setError('')

    api.getRuntimeLogs(repoName, 200)
      .then(d => { if (!cancelled && Array.isArray(d?.logs)) setLines(d.logs) })
      .catch(e => { if (!cancelled) setError(e.message) })
      .finally(() => {
        if (cancelled) return
        // tail=0 avoids duplicating the lines already fetched above.
        es = new EventSource(`${process.env.NEXT_PUBLIC_API_URL || ''}/apps/${encodeURIComponent(repoName)}/logs/stream?tail=0&token=${encodeURIComponent(api.token || '')}`)
        es.onopen = () => setLive(true)
        es.onerror = () => setLive(false)
        es.onmessage = (ev) => {
          if (pausedRef.current) return
          try {
            const data = JSON.parse(ev.data)
            if (typeof data.line === 'string') setLines(prev => [...prev, data.line].slice(-MAX_LINES))
          } catch { /* ignore keep-alives */ }
        }
      })
    return () => { cancelled = true; if (es) es.close() }
  }, [repoName])

  useEffect(() => { if (!paused && box.current) box.current.scrollTop = box.current.scrollHeight }, [lines, paused])

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          App logs <StatusBadge status={paused ? 'pending' : live ? 'running' : 'starting'}>{paused ? 'paused' : live ? 'live' : 'connecting'}</StatusBadge>
        </CardTitle>
        <CardDescription>What the running app prints. Secrets are masked.</CardDescription>
        <CardAction className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setPaused(p => !p)}>{paused ? <><Play /> Resume</> : <><Pause /> Pause</>}</Button>
          <Button variant="ghost" size="sm" onClick={() => setLines([])}><Eraser /> Clear</Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {error && <p className="mb-2 text-sm text-muted-foreground">{error}</p>}
        <LogBox ref={box} lines={lines} className="h-[28rem]" empty="No output yet. Lines appear here when the app prints something." />
      </CardContent>
    </Card>
  )
}
