// Key manager (owner only): master key versions, how many secrets use each, and Rotate. Data: GET /keys, POST /keys/rotate.
import { useState, useEffect, useCallback } from 'react'
import Layout from '../../components/Layout'
import { Badge, PageHeader, NoAccess, LoadingState, Modal } from '../../components/ui'
import api from '../../lib/api'
import { useAuth, useGuard } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

const ORIGIN = { env: 'ENCRYPTION_KEY', 'master.key': 'old key file', generated: 'generated', rotation: 'rotation' }

export default function AdminKeysPage() {
  const { user, loading: authLoading } = useGuard()
  const { can, access } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const allowed = can('keys.manage')

  const load = useCallback(() => {
    api.getKeys().then(d => { setData(d); setError('') }).catch(e => { setError(e.message); setData(d => d || { keys: [] }) })
  }, [])
  useEffect(() => { if (allowed) load() }, [allowed, load])

  const rotate = async () => {
    setBusy(true); setError(''); setNotice('')
    try {
      const r = await api.rotateKeys()
      setNotice(`Rotated to key version ${r.to_version}. ${r.rewrapped + r.migrated} secret${r.rewrapped + r.migrated === 1 ? '' : 's'} re-wrapped${r.migrated ? ` (${r.migrated} moved from the old format)` : ''}${r.failed ? `, ${r.failed} could not be read and were left as they were` : ''}.`)
      setConfirm(false)
      load()
    } catch (e) { setError(e.message); setConfirm(false) } finally { setBusy(false) }
  }

  if (authLoading || (user && !access)) return <Layout title="Keys" admin><LoadingState /></Layout>
  if (!allowed) return <Layout title="Keys" admin><NoAccess title="Only owners can manage keys" /></Layout>
  if (!data) return <Layout title="Keys" admin><LoadingState /></Layout>

  return (
    <Layout title="Keys" admin>
      <PageHeader
        title="Keys"
        description="Every secret has its own data key, locked by a master key. Rotating the master key re-locks every data key; the secrets themselves do not change."
        actions={<button className="btn btn-primary" onClick={() => setConfirm(true)} disabled={busy}>Rotate master key</button>}
      />

      {error && <p className="text-sm" role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
      {notice && <p className="text-sm" role="status" style={{ color: 'var(--green)' }}>{notice}</p>}

      <div className="metrics-grid" style={{ marginBottom: 'var(--space-4)' }}>
        <div className="metric-card"><div className="metric-label">Active key</div><div className="metric-value">v{data.active_version}</div></div>
        <div className="metric-card"><div className="metric-label">Secrets protected</div><div className="metric-value">{data.secrets_total}</div></div>
        <div className="metric-card">
          <div className="metric-label">Active key age</div>
          <div className="metric-value">{data.active_age_days ?? '-'}<span className="text-sm text-muted"> days</span></div>
          <div className="metric-sub text-xs" style={{ color: data.rotation_due ? 'var(--red)' : 'var(--text-muted)' }}>
            {data.rotation_due ? `Rotation due (every ${data.rotate_after_days} days)` : `Rotate every ${data.rotate_after_days} days`}
          </div>
        </div>
      </div>

      {data.rotation_due && (
        <div className="card" style={{ marginBottom: 'var(--space-4)', borderColor: 'var(--red)' }}>
          <div className="card-body text-sm">The active master key is {data.active_age_days} days old. Rotate it: it takes a second and nothing has to be redeployed.</div>
        </div>
      )}
      {data.legacy_secrets > 0 && (
        <p className="text-sm text-muted">{data.legacy_secrets} secret{data.legacy_secrets === 1 ? ' is' : 's are'} still in the old format (one key for everything). Rotating moves {data.legacy_secrets === 1 ? 'it' : 'them'} to one data key per secret.</p>
      )}
      {data.env_key_still_needed && (
        <p className="text-sm text-muted">Key version 1 comes from <span className="text-mono">ENCRYPTION_KEY</span>. Keep that variable set until no secret uses version 1 (rotate to move them).</p>
      )}

      <div className="table-wrap">
        <table>
          <thead><tr><th>Version</th><th>Status</th><th>Created</th><th>From</th><th>Secrets</th><th>Uses since start</th><th>Last used</th></tr></thead>
          <tbody>
            {data.keys.map(k => (
              <tr key={k.version}>
                <td className="text-mono"><strong>v{k.version}</strong></td>
                <td>{k.active ? <Badge variant="success">Active</Badge> : <Badge variant="neutral">Retired {k.retired_at ? formatDate(k.retired_at) : ''}</Badge>}</td>
                <td className="text-xs">{formatDate(k.created_at)}</td>
                <td className="text-xs">{ORIGIN[k.origin] || k.origin}</td>
                <td>{k.secrets}</td>
                <td className="text-xs text-mono">{k.uses_since_start.encrypt} enc · {k.uses_since_start.decrypt} dec</td>
                <td className="text-xs">{k.last_used_at ? formatDate(k.last_used_at) : <span className="text-muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted" style={{ marginTop: 'var(--space-3)' }}>{data.note} Key material is never shown here or sent by the API. Back up <span className="text-mono">data/keyring.json</span>: without it, stored secrets cannot be read.</p>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Rotate the master key?">
        <p className="text-sm">A new master key (v{data.active_version + 1}) becomes active, and the data key of every stored secret is re-locked with it. Apps keep running and nothing needs a redeploy. The old key is kept as retired.</p>
        <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={() => setConfirm(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={rotate} disabled={busy}>{busy ? 'Rotating…' : 'Rotate now'}</button>
        </div>
      </Modal>
    </Layout>
  )
}
