// Node logs (owner only): Sentinel, pipeline, nginx, Docker and container logs of this server in one view.
// Data: GET /nodelogs (filters, live tail with after_id), GET /nodelogs/summary, GET /nodelogs/download, POST /nodelogs/collect.
import { useState, useEffect, useCallback, useRef } from 'react'
import Layout from '../../components/Layout'
import { PageHeader, NoAccess, LoadingState } from '../../components/ui'
import api from '../../lib/api'
import { useAuth, useGuard } from '../../lib/AuthContext'

const SOURCES = [['', 'All sources'], ['sentinel', 'Sentinel'], ['pipeline', 'Pipeline'], ['nginx', 'nginx'], ['docker', 'Docker events'], ['container', 'Containers'], ['process', 'Sentinel process']]
const LEVEL_COLOR = { error: '#FF6A5F', warn: '#F5B841', info: '#9C988C' }
const EMPTY = { source: '', level: '', app: '', q: '' }
const time = (iso) => { try { return new Date(iso).toLocaleString('en-GB', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) } catch { return iso } }

export default function NodeLogsPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, access } = useAuth()
  const allowed = can('node.view')
  const [summary, setSummary] = useState(null)
  const [lines, setLines] = useState(null)
  const [form, setForm] = useState(EMPTY)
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

  if (authLoading || (user && !access)) return <Layout title="Node logs" admin><LoadingState /></Layout>
  if (!allowed) return <Layout title="Node logs" admin><NoAccess title="Only owners can see the server's logs" /></Layout>
  if (!lines) return <Layout title="Node logs" admin><LoadingState /></Layout>

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const apply = (e) => { e.preventDefault(); setFilters({ ...form }) }
  const download = () => api.download('/nodelogs/download', filters, 'sentinel-node-logs.log').catch(e => setError(e.message))
  const src = summary ? summary.sources : {}

  return (
    <Layout title="Node logs" admin>
      <PageHeader
        title="Node logs"
        description="The logs of this server: Sentinel, deploy pipelines, nginx, Docker events and your apps' containers. Secrets and link tokens are masked."
        actions={<div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button className={`btn ${live ? 'btn-primary' : 'btn-outline'}`} onClick={() => setLive(v => !v)} aria-pressed={live}>{live ? '● Live' : 'Live tail'}</button>
          <button className="btn btn-outline" onClick={download}>Download</button>
        </div>}
      />

      <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', marginBottom: 'var(--space-3)' }}>
        {SOURCES.slice(1).map(([id, label]) => {
          const c = src[id] || { error: 0, warn: 0, info: 0 }
          const total = c.error + c.warn + c.info
          return (
            <button key={id} type="button" className="badge badge-neutral" onClick={() => { const f = { ...form, source: id }; setForm(f); setFilters(f) }}
              style={{ cursor: 'pointer', padding: '4px 10px', border: filters.source === id ? '2px solid var(--accent)' : undefined }}>
              {label}: {total}{c.error ? <span style={{ color: 'var(--red)', marginLeft: 6 }}>{c.error} errors</span> : null}
            </button>
          )
        })}
        <span className="text-xs text-muted" style={{ alignSelf: 'center' }}>last 24 hours · kept {summary ? summary.retention_days : '-'} days</span>
      </div>

      <form onSubmit={apply} className="card" style={{ marginBottom: 'var(--space-3)' }}>
        <div className="card-body" style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', alignItems: 'end' }}>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">Source</span>
            <select className="form-input" value={form.source} onChange={set('source')}>{SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">Level</span>
            <select className="form-input" value={form.level} onChange={set('level')}>
              <option value="">Any level</option><option value="error">Errors</option><option value="warn">Warnings</option><option value="info">Info</option>
            </select>
          </label>
          <label className="form-group" style={{ margin: 0 }}><span className="form-label">App</span>
            <select className="form-input" value={form.app} onChange={set('app')}>
              <option value="">Any app</option>{(summary?.apps || []).map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label className="form-group" style={{ margin: 0, gridColumn: 'span 2' }}><span className="form-label">Search</span>
            <input className="form-input" value={form.q} onChange={set('q')} placeholder="e.g. 502, ECONNREFUSED, oom" maxLength={200} />
          </label>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button type="submit" className="btn btn-primary">Apply</button>
            {Object.values(filters).some(Boolean) && <button type="button" className="btn btn-ghost" onClick={() => { setForm(EMPTY); setFilters(EMPTY) }}>Clear</button>}
          </div>
        </div>
      </form>

      {error && <p className="text-sm" role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
      {summary?.last_run?.status && Object.entries(summary.last_run.status).filter(([, s]) => !s.ok).map(([k, s]) => (
        <p key={k} className="text-xs text-muted" style={{ margin: '0 0 4px' }}>{k.replace('_', ' ')}: {s.reason}</p>
      ))}

      <div ref={box} style={{ background: '#121210', color: '#E8E4DA', borderRadius: 14, border: '2px solid #121210', padding: 'var(--space-3)', height: '62vh', minHeight: 320, overflow: 'auto', fontFamily: 'var(--font-mono)', fontSize: 12.5, lineHeight: 1.55 }}
        role="log" aria-live={live ? 'polite' : 'off'}>
        {more && lines.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={older} style={{ color: '#E8E4DA', marginBottom: 8 }}>Load older lines</button>}
        {lines.length === 0 && <div style={{ color: '#9C988C' }}>No lines yet{Object.values(filters).some(Boolean) ? ' for these filters' : ''}. Lines are collected every 15 seconds.</div>}
        {lines.map(l => (
          <div key={l.id} style={{ display: 'flex', gap: 10, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            <span style={{ color: '#6E6A60', flexShrink: 0 }}>{time(l.at)}</span>
            <span style={{ color: LEVEL_COLOR[l.level], flexShrink: 0, width: 42 }}>{l.level.toUpperCase()}</span>
            <span style={{ color: '#FFB089', flexShrink: 0 }}>{l.source}{l.app ? `/${l.app}` : ''}</span>
            <span style={{ color: l.level === 'error' ? '#FFD2CC' : undefined }}>{l.message}</span>
          </div>
        ))}
      </div>
    </Layout>
  )
}
