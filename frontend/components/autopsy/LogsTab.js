// Live runtime logs of the running app: the last lines (GET /apps/:repo/logs), then a live stream
// (GET /apps/:repo/logs/stream, Server-Sent Events). The server already redacts secrets from these lines.
import { useState, useEffect, useRef } from 'react'
import { Card, Badge, Terminal } from '../ui'
import api from '../../lib/api'

const MAX_LINES = 1000

export default function LogsTab({ repoName }) {
  const [lines, setLines] = useState([])
  const [live, setLive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [error, setError] = useState('')
  const pausedRef = useRef(false)
  pausedRef.current = paused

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
        const token = api.token || ''
        // tail=0 avoids duplicating the lines already fetched by getRuntimeLogs above.
        const url = `${process.env.NEXT_PUBLIC_API_URL || ''}/apps/${encodeURIComponent(repoName)}/logs/stream?tail=0&token=${encodeURIComponent(token)}`
        es = new EventSource(url)
        es.onopen = () => setLive(true)
        es.onerror = () => setLive(false)
        es.onmessage = (ev) => {
          if (pausedRef.current) return
          try {
            const data = JSON.parse(ev.data)
            if (typeof data.line === 'string') setLines(prev => [...prev, data.line].slice(-MAX_LINES))
          } catch {}
        }
      })

    return () => { cancelled = true; if (es) es.close() }
  }, [repoName])

  return (
    <Card
      title="Live app logs"
      actions={
        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
          <Badge variant={live && !paused ? 'success' : 'default'}>{paused ? 'Paused' : live ? 'Live' : 'Connecting'}</Badge>
          <button className="btn btn-ghost btn-sm" onClick={() => setPaused(p => !p)}>{paused ? 'Resume' : 'Pause'}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setLines([])}>Clear</button>
        </div>
      }
    >
      {error && <p className="text-sm text-muted">{error}</p>}
      {lines.length === 0 && !error
        ? <p className="text-muted">No output yet. Logs appear here when the app prints something.</p>
        : <Terminal lines={lines} id={`runtime-${repoName}`} />}
    </Card>
  )
}
