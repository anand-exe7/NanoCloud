// Versions / Roll Back list (Safe Rollout). Data: GET /apps/:repo/versions, newest first.
// Rollback: the existing per-deployment route. "Copy link": a signed 24h one-click rollback link.
import { useState, useEffect, useCallback } from 'react'
import { Card, Badge, LoadingState } from '../ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/AuthContext'
import { formatDate } from '../../lib/utils'

export default function VersionList({ repoName }) {
  const { can } = useAuth() // rolling back needs the "deploy" permission; viewers only look
  const [versions, setVersions] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(() => {
    if (!repoName) return
    api.getVersions(repoName)
      .then(d => { setVersions(Array.isArray(d) ? d : []); setError('') })
      .catch(e => { setVersions([]); setError(e.message) })
  }, [repoName])
  useEffect(load, [load])

  const rollback = async (v) => {
    if (!confirm(`Roll back ${repoName} to ${(v.commit_hash || v.deployment_id).slice(0, 7)}?\n\nThe version that is live now will be replaced.`)) return
    setBusy(v.deployment_id); setNotice(''); setError('')
    try {
      await api.rollbackToDeployment(repoName, v.deployment_id)
      setNotice('Rollback started. Refresh in a few seconds to see the new active version.')
      setTimeout(load, 4000)
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  const copyLink = async (v) => {
    setBusy(v.deployment_id); setNotice(''); setError('')
    try {
      const { path, expires_at } = await api.createRollbackToken(repoName, v.deployment_id)
      const url = `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH || ''}${path}`
      try { await navigator.clipboard.writeText(url); setNotice(`Link copied. It works until ${formatDate(expires_at)}.`) }
      catch { setNotice(`Copy this link (valid until ${formatDate(expires_at)}): ${url}`) }
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  if (versions === null) return <Card title="Versions"><LoadingState /></Card>

  return (
    <Card title="Versions" actions={<button className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>}>
      {error && <p className="text-sm" style={{ color: 'var(--danger, #c0392b)' }}>{error}</p>}
      {notice && <p className="text-sm text-muted" style={{ wordBreak: 'break-all' }}>{notice}</p>}
      {versions.length === 0 ? (
        <p className="text-muted">No versions yet. Deploy the app first.</p>
      ) : versions.map(v => {
        const missing = v.image_available === false
        return (
          <div key={v.deployment_id} className="app-card" style={{ cursor: 'default', marginBottom: 'var(--space-2)' }}>
            <div className="app-card-info" style={{ flex: 1 }}>
              <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="text-mono">{(v.commit_hash || '').slice(0, 7) || v.deployment_id}</span>
                <span className="text-mono text-xs text-muted">{v.branch || 'main'}</span>
                {v.active && <Badge variant="success">Live</Badge>}
                {v.previous && !v.active && <Badge variant="info">Previous</Badge>}
                {missing && <Badge variant="warning">Image removed</Badge>}
              </div>
              <div className="text-xs text-muted">{v.deployed_at ? formatDate(v.deployed_at) : ''}</div>
            </div>
            {!v.active && can('app.deploy', repoName) && (
              <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                <button className="btn btn-outline btn-sm" disabled={busy === v.deployment_id || missing}
                  title={missing ? 'The image for this version was cleaned up, so it cannot be restored' : ''}
                  onClick={() => rollback(v)}>Roll back</button>
                <button className="btn btn-ghost btn-sm" disabled={busy === v.deployment_id || missing} onClick={() => copyLink(v)}>Copy link</button>
              </div>
            )}
          </div>
        )
      })}
    </Card>
  )
}
