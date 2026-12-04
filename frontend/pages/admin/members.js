// Members, roles and invite links (owner only). Data: /members, /invites, /orgs/me.
import { useState, useEffect, useCallback } from 'react'
import Layout from '../../components/Layout'
import { Card, PageHeader, Badge, RoleBadge, NoAccess, LoadingState, Modal } from '../../components/ui'
import api from '../../lib/api'
import { useAuth, useGuard } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const ROLE_HELP = {
  owner: 'Everything, on every app. Manages people, roles and keys.',
  developer: 'Deploys, rolls back and edits settings and variables on the apps they create or are given.',
  viewer: 'Read-only on the apps they are given. Never sees variable values.',
}
const STATUS_VARIANT = { pending: 'info', used: 'success', expired: 'secondary', revoked: 'secondary' }

function InviteDialog({ open, onClose, apps, onCreated }) {
  const [role, setRole] = useState('developer')
  const [chosen, setChosen] = useState([])
  const [note, setNote] = useState('')
  const [hours, setHours] = useState(72)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => { if (open) { setRole('developer'); setChosen([]); setNote(''); setHours(72); setError(''); setLink(''); setCopied(false) } }, [open])

  const toggle = (name) => setChosen(c => c.includes(name) ? c.filter(x => x !== name) : [...c, name])

  const create = async () => {
    setBusy(true); setError('')
    try {
      const r = await api.createInvite({ role, apps: role === 'owner' ? [] : chosen, note: note.trim(), expires_in_hours: Number(hours) })
      setLink(`${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH || ''}${r.path}`)
      onCreated()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true) } catch { setCopied(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={link ? 'Invite link ready' : 'Invite someone'}>
      {link ? (
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <p className="text-sm">Send this link to the person. <strong>It is shown only once</strong> and works for one sign-up.</p>
          <input className="form-input text-mono" readOnly value={link} onFocus={e => e.target.select()} />
          <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
            <button className="btn btn-outline" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
            <button className="btn btn-primary" onClick={onClose}>Done</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <div className="form-group">
            <label className="form-label">Role</label>
            <select className="form-input" value={role} onChange={e => setRole(e.target.value)}>
              <option value="developer">Developer</option>
              <option value="viewer">Viewer</option>
              <option value="owner">Owner</option>
            </select>
            <p className="text-xs text-muted">{ROLE_HELP[role]}</p>
          </div>
          {role !== 'owner' && (
            <div className="form-group">
              <label className="form-label">Apps they can reach from day one</label>
              {apps.length === 0 ? <p className="text-xs text-muted">No apps yet. You can give access later.</p> : apps.map(a => (
                <label key={a} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', padding: '2px 0' }}>
                  <input type="checkbox" checked={chosen.includes(a)} onChange={() => toggle(a)} />
                  <span className="text-sm">{a}</span>
                </label>
              ))}
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Note (only you see it)</label>
            <input className="form-input" maxLength={120} value={note} onChange={e => setNote(e.target.value)} placeholder="For example: new frontend developer" />
          </div>
          <div className="form-group">
            <label className="form-label">Link works for</label>
            <select className="form-input" value={hours} onChange={e => setHours(e.target.value)}>
              <option value={24}>1 day</option>
              <option value={72}>3 days</option>
              <option value={168}>7 days</option>
              <option value={720}>30 days</option>
            </select>
          </div>
          {error && <p className="text-sm" style={{ color: 'var(--danger, #c0392b)' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={create} disabled={busy}>{busy ? 'Creating…' : 'Create invite link'}</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

export default function AdminMembersPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, org, refreshAccess } = useAuth()
  const [members, setMembers] = useState(null)
  const [invites, setInvites] = useState([])
  const [apps, setApps] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState(false)
  const [orgName, setOrgName] = useState('')

  const allowed = can('members.manage')

  const load = useCallback(() => {
    Promise.all([api.listMembers(), api.listInvites(), api.listApps().catch(() => [])])
      .then(([m, i, a]) => {
        setMembers(Array.isArray(m) ? m : [])
        setInvites(Array.isArray(i) ? i : [])
        setApps(Array.isArray(a) ? a.map(x => x.repo_name || x.name).filter(Boolean) : [])
        setError('')
      })
      .catch(e => { setMembers([]); setError(e.message) })
  }, [])

  useEffect(() => { if (allowed) load() }, [allowed, load])
  useEffect(() => { if (org) setOrgName(org.name) }, [org])

  const changeRole = async (m, role) => {
    setError(''); setNotice('')
    try { await api.updateMemberRole(m.id, role); setNotice(`${m.username} is now ${role}.`); load(); refreshAccess() }
    catch (e) { setError(e.message); load() }
  }
  const remove = async (m) => {
    if (!confirm(`Remove ${m.username}?\n\nThey are signed out at once. Apps they created stay and move to you.`)) return
    setError(''); setNotice('')
    try { await api.removeMember(m.id); setNotice(`${m.username} was removed.`); load() } catch (e) { setError(e.message) }
  }
  const revoke = async (i) => {
    try { await api.revokeInvite(i.id); load() } catch (e) { setError(e.message) }
  }
  const rename = async () => {
    setError(''); setNotice('')
    try { await api.renameOrg(orgName.trim()); setNotice('Organization renamed.'); refreshAccess() } catch (e) { setError(e.message) }
  }

  if (authLoading || (user && !org && !members)) return <Layout title="Members" admin><LoadingState /></Layout>
  if (!allowed) {
    return <Layout title="Members" admin><NoAccess title="Only owners can manage members" /></Layout>
  }
  if (members === null) return <Layout title="Members" admin><LoadingState /></Layout>

  const pending = invites.filter(i => i.status === 'pending')
  const owners = members.filter(m => m.role === 'owner').length

  return (
    <Layout title="Members" admin>
      <PageHeader
        title="Members"
        description={`${org ? org.name : 'Your organization'}: who is in, what they can do, and which apps they can reach`}
        actions={<button className="btn btn-primary" onClick={() => setDialog(true)}>Invite someone</button>}
      />
      {error && <p className="text-sm" style={{ color: 'var(--danger, #c0392b)' }}>{error}</p>}
      {notice && <p className="text-sm text-muted">{notice}</p>}

      <Card title={`People (${members.length})`}>
        {members.map(m => {
          const reach = new Set([...(m.apps?.owned || []), ...(m.apps?.granted || [])])
          const isMe = user && (m.id === user.id || m.username === user.username)
          return (
            <div key={m.id} className="app-card" style={{ cursor: 'default', marginBottom: 'var(--space-2)', alignItems: 'center' }}>
              <div className="app-card-info" style={{ flex: 1 }}>
                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong>{m.username}</strong>
                  {isMe && <Badge variant="default">you</Badge>}
                  <RoleBadge role={m.role} />
                </div>
                <div className="text-xs text-muted">
                  {m.email} · {m.role === 'owner' ? 'all apps' : `${reach.size} app${reach.size === 1 ? '' : 's'}`}
                  {m.created_at ? ` · joined ${formatDate(m.created_at)}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
                <select className="form-input" style={{ width: 'auto' }} value={m.role} onChange={e => changeRole(m, e.target.value)}
                  aria-label={`Role of ${m.username}`} disabled={m.role === 'owner' && owners <= 1}
                  title={m.role === 'owner' && owners <= 1 ? 'There must always be one owner' : ''}>
                  <option value="owner">Owner</option>
                  <option value="developer">Developer</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button className="btn btn-ghost btn-sm" onClick={() => remove(m)} disabled={isMe || (m.role === 'owner' && owners <= 1)}>Remove</button>
              </div>
            </div>
          )
        })}
        <p className="text-xs text-muted">
          Role changes apply at once, even for people who are signed in. To choose which apps someone can reach, open the app and use its <strong>Access</strong> tab.
        </p>
      </Card>

      <Card title={`Invite links${pending.length ? ` (${pending.length} waiting)` : ''}`}>
        {invites.length === 0 ? <p className="text-muted">No invites yet. Use “Invite someone” to add a teammate.</p> : invites.map(i => (
          <div key={i.id} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', padding: 'var(--space-2) 0', borderTop: '1px solid var(--border)' }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                <RoleBadge role={i.role} />
                <Badge variant={STATUS_VARIANT[i.status] || 'default'}>{i.status}</Badge>
                {i.note && <span className="text-sm">{i.note}</span>}
              </div>
              <div className="text-xs text-muted">
                {i.status === 'used' ? `used by ${i.used_by}` : `expires ${formatDate(i.expires_at)}`}
                {i.apps && i.apps.length ? ` · apps: ${i.apps.join(', ')}` : ''}
                {i.created_by ? ` · created by ${i.created_by}` : ''}
              </div>
            </div>
            {i.status === 'pending' && <button className="btn btn-ghost btn-sm" onClick={() => revoke(i)}>Revoke</button>}
          </div>
        ))}
        <p className="text-xs text-muted">There is no email: copy the link and send it yourself. A link works once and the full link is never shown again.</p>
      </Card>

      <Card title="Organization">
        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
          <input className="form-input" style={{ maxWidth: 320 }} maxLength={80} value={orgName} onChange={e => setOrgName(e.target.value)} aria-label="Organization name" />
          <button className="btn btn-outline" onClick={rename} disabled={!orgName.trim() || (org && orgName.trim() === org.name)}>Rename</button>
        </div>
      </Card>

      <InviteDialog open={dialog} onClose={() => setDialog(false)} apps={apps} onCreated={load} />
    </Layout>
  )
}
