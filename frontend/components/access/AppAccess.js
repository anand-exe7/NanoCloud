// Who can reach one app (owner only). Data: GET/PUT /apps/:repo/access and GET /members.
// Owners always reach every app and the person who created the app always reaches it: only the others are listed.
import { useState, useEffect, useCallback } from 'react'
import { Card, RoleBadge, LoadingState } from '../ui'
import api from '../../lib/api'

export default function AppAccess({ repoName }) {
  const [members, setMembers] = useState(null)
  const [creator, setCreator] = useState(null)
  const [selected, setSelected] = useState([])
  const [saved, setSaved] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', err: false })

  const load = useCallback(() => {
    Promise.all([api.listMembers(), api.getAppAccess(repoName)])
      .then(([m, a]) => {
        setMembers(Array.isArray(m) ? m : [])
        setCreator(a.creator || null)
        const ids = (a.granted || []).map(u => u.id)
        setSelected(ids); setSaved(ids)
      })
      .catch(e => { setMembers([]); setMsg({ text: e.message, err: true }) })
  }, [repoName])
  useEffect(() => { if (repoName) load() }, [repoName, load])

  if (members === null) return <Card title="Who can reach this app"><LoadingState /></Card>

  const toggle = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  const changed = selected.length !== saved.length || selected.some(id => !saved.includes(id))

  const save = async () => {
    setBusy(true); setMsg({ text: '', err: false })
    try {
      await api.setAppAccess(repoName, selected)
      setSaved(selected)
      setMsg({ text: 'Saved. The change applies at once.', err: false })
    } catch (e) { setMsg({ text: e.message, err: true }) } finally { setBusy(false) }
  }

  // Owners and the creator reach the app anyway, so they are not listed.
  const others = members.filter(m => m.role !== 'owner' && !(creator && m.id === creator.id))

  return (
    <Card title="Who can reach this app" actions={<button className="btn btn-primary btn-sm" onClick={save} disabled={busy || !changed}>{busy ? 'Saving…' : 'Save access'}</button>}>
      <p className="text-sm text-muted" style={{ marginTop: 0 }}>
        Owners always reach every app{creator ? `, and ${creator.username} created this one` : ''}. Tick the people who should also see it.
        What they can DO there depends on their role.
      </p>
      {others.length === 0 ? <p className="text-muted">There is nobody else to give access to yet. Invite teammates from Admin → Members.</p> : others.map(m => (
        <label key={m.id} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', padding: 'var(--space-2) 0', borderTop: '1px solid var(--border)' }}>
          <input type="checkbox" checked={selected.includes(m.id)} onChange={() => toggle(m.id)} />
          <span style={{ flex: 1 }}><strong>{m.username}</strong> <span className="text-xs text-muted">{m.email}</span></span>
          <RoleBadge role={m.role} />
        </label>
      ))}
      {msg.text && <p className="text-sm" style={{ color: msg.err ? 'var(--danger, #c0392b)' : 'inherit' }}>{msg.text}</p>}
    </Card>
  )
}
