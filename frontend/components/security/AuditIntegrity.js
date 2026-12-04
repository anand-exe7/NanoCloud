// Tamper-evident audit log (add-on 3). Data: GET /audit-log/verify (admin only; AUDIT_CHAIN=1 on the server).
// { enabled, intact, checked, first_broken_id, reason, head_hash, head_matches }
import { useState, useEffect } from 'react'
import { Card, Badge } from '../ui'
import api from '../../lib/api'

const HEAD_KEY = 'sentinel_audit_head'

export default function AuditIntegrity() {
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  useEffect(() => { try { setSaved(localStorage.getItem(HEAD_KEY) || '') } catch {} }, [])

  const verify = async (useSaved) => {
    setBusy(true); setError('')
    try { setRes(await api.verifyAuditLog(useSaved && saved ? saved : undefined)) }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { verify(false) }, [])

  const saveHead = () => {
    if (!res?.head_hash) return
    try { localStorage.setItem(HEAD_KEY, res.head_hash); setSaved(res.head_hash) } catch {}
  }

  let badge = <Badge variant="default">Not checked</Badge>
  if (res && res.enabled === false) badge = <Badge variant="default">Off</Badge>
  else if (res && res.intact) badge = <Badge variant="success">Log intact</Badge>
  else if (res && res.intact === false) badge = <Badge variant="danger">{res.first_broken_id != null ? `Tampered at entry #${res.first_broken_id}` : 'Entries missing'}</Badge>

  return (
    <Card title="Log integrity" actions={<button className="btn btn-outline btn-sm" onClick={() => verify(true)} disabled={busy}>{busy ? 'Checking…' : 'Verify integrity'}</button>}>
      <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
        {badge}
        {res?.enabled && <span className="text-sm text-muted">{res.checked} entries checked</span>}
      </div>
      {error && <p className="text-sm" style={{ color: 'var(--danger, #c0392b)' }}>{error}</p>}
      {res && res.enabled === false && <p className="text-sm text-muted">{res.message}</p>}
      {res?.enabled && res.intact === false && res.reason && <p className="text-sm">{res.reason}.</p>}
      {res?.enabled && res.head_hash && (
        <>
          <p className="text-xs text-muted" style={{ wordBreak: 'break-all' }}>Latest hash: <code>{res.head_hash}</code></p>
          <button className="btn btn-ghost btn-sm" onClick={saveHead}>Remember this hash in this browser</button>
          {saved && <span className="text-xs text-muted" style={{ marginLeft: 8 }}>Saved hash is used by “Verify integrity” to catch deleted newest entries.</span>}
        </>
      )}
      <p className="text-xs text-muted" style={{ marginTop: 'var(--space-2)' }}>
        What this proves: no entry was edited or removed from the middle of the log. What it does not: someone who has both the database and the server key could rebuild the chain, and deleting the very newest entries is only caught if you saved the latest hash somewhere else earlier.
      </p>
    </Card>
  )
}
