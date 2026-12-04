import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Layout from '../../../components/Layout'
import { Card, PageHeader, StatusBadge, Tabs, LoadingState, MetricsGrid } from '../../../components/ui'
import VersionList from '../../../components/versions/VersionList'
import PreflightReport from '../../../components/preflight/PreflightReport'
import LogsTab from '../../../components/autopsy/LogsTab'
import AlertSettings from '../../../components/alerts/AlertSettings'
import QuarantineButton from '../../../components/security/QuarantineButton'
import ChaosDrillButton from '../../../components/chaos/ChaosDrillButton'
import AppAccess from '../../../components/access/AppAccess'
import CanaryPanel from '../../../components/deploy/CanaryPanel'
import PublicUrl from '../../../components/tunnel/PublicUrl'
import api from '../../../lib/api'
import { useGuard, useAuth } from '../../../lib/AuthContext'
import { formatDate, timeAgo } from '../../../lib/utils'

const TAB_IDS = ['overview', 'deployments', 'strategy', 'public', 'versions', 'logs', 'autopsies', 'preflight', 'alerts', 'security', 'access', 'env', 'domains', 'settings']

// Crash history of the app, newest first. Each row opens the autopsy page.
function AutopsyList({ repoName, canCheck }) {
  const [list, setList] = useState(null)
  const [checking, setChecking] = useState(false)
  const [checkMsg, setCheckMsg] = useState('')

  const load = () => {
    api.listAutopsies(repoName).then(l => setList(Array.isArray(l) ? l : [])).catch(() => setList([]))
  }
  useEffect(() => { load() }, [repoName])

  const runCheck = async () => {
    setChecking(true); setCheckMsg('')
    try {
      const res = await api.post(`/apps/${encodeURIComponent(repoName)}/crashes`, {})
      if (res && res.id) {
        setCheckMsg(`Crash detected (${res.reason}) — recorded autopsy ${res.id}.`)
        load()
      } else {
        setCheckMsg('Container is healthy — no crash detected.')
      }
    } catch (e) { setCheckMsg(e.message) } finally { setChecking(false) }
  }

  if (list === null) return <Card title="Crash autopsies"><LoadingState /></Card>
  return (
    <Card title={`Crash autopsies (${list.length})`} actions={
      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <button className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>
        {canCheck && <button className="btn btn-outline btn-sm" onClick={runCheck} disabled={checking}>{checking ? 'Checking…' : 'Check container now'}</button>}
      </div>
    }>
      {checkMsg && <p className="text-xs text-muted" style={{ marginBottom: 'var(--space-2)' }}>{checkMsg}</p>}
      {list.length === 0 ? <p className="text-muted">No crashes recorded yet. When the app crashes (OOM, restart loop, non-zero exit, or failed health checks), Sentinel automatically captures logs, commit diff, and playbook fixes here.</p> : list.map(a => {
        const sugCount = Array.isArray(a.suggestions) ? a.suggestions.length : 0
        return (
        <Link key={a.id} href={`/dashboard/apps/${encodeURIComponent(repoName)}/autopsy?id=${encodeURIComponent(a.id)}`} className="app-card" style={{ marginBottom: 'var(--space-2)' }}>
          <div className="app-card-info" style={{ flex: 1, display: 'grid', gap: 4 }}>
            <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="badge badge-danger">{String(a.reason).replace('_', ' ')}</span>
              {a.exit_code != null && <span className="badge badge-default text-mono">exit {a.exit_code}</span>}
              {a.oom_killed && <span className="badge badge-danger">OOM</span>}
              {a.drill && <span className="badge badge-info">DRILL</span>}
              <span className={`badge badge-${a.rollback_status === 'success' ? 'success' : a.rollback_status === 'failed' ? 'danger' : 'default'}`}>rollback: {a.rollback_status}</span>
              {sugCount > 0 && <span className="badge badge-warning">{sugCount} playbook fix{sugCount > 1 ? 'es' : ''}</span>}
            </div>
            <div className="text-xs text-muted" style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
              <code className="text-mono">{a.id}</code>
              <span>{a.detected_at ? formatDate(a.detected_at) : ''}</span>
              {a.rolled_back_to && <span>→ restored <code className="text-mono">{a.rolled_back_to}</code></span>}
            </div>
          </div>
        </Link>
        )
      })}
    </Card>
  )
}

export default function AppDetailPage() {
  useGuard()
  const { can } = useAuth() // what this person's role allows (the server enforces it as well)
  const router = useRouter()
  const { name } = router.query
  const [app, setApp] = useState(null)
  const [deployments, setDeployments] = useState([])
  const [envVars, setEnvVars] = useState([])
  const [envKey, setEnvKey] = useState('')
  const [envValue, setEnvValue] = useState('')
  const [envBusy, setEnvBusy] = useState(false)
  const [envError, setEnvError] = useState('')
  const [domains, setDomains] = useState([])
  const [selectedTab, setTab] = useState('overview')
  const [loading, setLoading] = useState(true)

  // ?tab=autopsies etc. (used by links in alerts and by the Failure Playbook buttons)
  useEffect(() => {
    const t = router.query.tab
    if (typeof t === 'string' && TAB_IDS.includes(t)) setTab(t)
    if (typeof router.query.key === 'string' && router.query.key) setEnvKey(router.query.key)
  }, [router.query.tab, router.query.key])

  const decodedName = name ? decodeURIComponent(name) : ''

  useEffect(() => {
    if (!decodedName) return
    setLoading(true)
    Promise.all([
      api.getApp(decodedName).catch(() => null),
      api.listAppDeployments(decodedName).catch(() => []),
      api.listCustomDomains(decodedName).catch(() => []),
    ]).then(([a, deps, doms]) => {
      setApp(a)
      if (Array.isArray(deps)) setDeployments(deps)
      if (Array.isArray(doms)) setDomains(doms)
      setLoading(false)
    })
  }, [decodedName])

  const loadEnvVars = () => {
    if (!decodedName) return
    api.listEnvVars(decodedName)
      .then(list => setEnvVars(Array.isArray(list) ? list : []))
      .catch(() => setEnvVars([]))
  }

  // Fetch env vars when tab changes to env
  useEffect(() => {
    if (selectedTab === 'env' && decodedName) loadEnvVars()
  }, [selectedTab, decodedName])

  const saveEnvVar = async (e) => {
    e.preventDefault()
    if (!envKey.trim()) return
    setEnvBusy(true); setEnvError('')
    try {
      await api.setEnvVar(decodedName, envKey.trim(), envValue)
      setEnvKey(''); setEnvValue('')
      loadEnvVars()
    } catch (err) { setEnvError(err.message) }
    setEnvBusy(false)
  }

  const removeEnvVar = async (key) => {
    if (!confirm(`Delete environment variable ${key}?`)) return
    try {
      await api.deleteEnvVar(decodedName, key)
      loadEnvVars()
    } catch (err) { setEnvError(err.message) }
  }

  const triggerDeploy = async () => {
    try {
      await api.triggerDeploy(decodedName, { branch: 'main' })
      alert('Deployment triggered!')
      api.listAppDeployments(decodedName).then(deps => { if (Array.isArray(deps)) setDeployments(deps) }).catch(() => {})
    } catch (err) { alert(err.message) }
  }

  const rollback = async (depId) => {
    if (!confirm('Rollback to this deployment?')) return
    try {
      await api.rollbackToDeployment(decodedName, depId)
      alert('Rollback initiated!')
    } catch (err) { alert(err.message) }
  }

  if (loading || !name) return <Layout title="App"><LoadingState /></Layout>
  if (!app) return <Layout title="App"><PageHeader title="App Not Found" /><p className="text-muted">This app does not exist.</p></Layout>

  const appName = app.name || app.app_name || app.repo_name || decodedName
  // Tabs follow what this person's role allows on this app. (The server enforces it too: this only hides what
  // would be refused.) Viewers never see Environment; Security is for owners and the app's creator.
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'deployments', label: 'Deployments' },
    { id: 'strategy', label: 'Deploy strategy' },
    { id: 'public', label: 'Public URL' },
    { id: 'versions', label: 'Versions' },
    { id: 'logs', label: 'Live logs' },
    { id: 'autopsies', label: 'Autopsies' },
    { id: 'preflight', label: 'Pre-flight' },
    { id: 'alerts', label: 'Alerts' },
    can('app.admin', decodedName) && { id: 'security', label: 'Security' },
    can('members.manage') && { id: 'access', label: 'Access' },
    can('app.env.read', decodedName) && { id: 'env', label: 'Environment' },
    { id: 'domains', label: 'Domains' },
    can('app.manage', decodedName) && { id: 'settings', label: 'Settings' },
  ].filter(Boolean)
  // A tab this role cannot see (for example from an old link) falls back to Overview.
  const tab = tabs.some(t => t.id === selectedTab) ? selectedTab : 'overview'

  return (
    <Layout title={appName}>
      <PageHeader title={appName} description={app.description || app.repo_url || ''}>
        <Link href="/dashboard/apps" className="btn btn-ghost btn-sm">Back to Apps</Link>
      </PageHeader>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'overview' && (
        <>
          <MetricsGrid metrics={[
            { label: 'Status', value: <StatusBadge status={app.status || 'unknown'} /> },
            { label: 'Deployments', value: String(deployments.length) },
            { label: 'Port', value: String(app.host_port || app.container_port || '-') },
            { label: 'Domains', value: String(domains.length || (app.domain ? 1 : 0)) },
          ]} />
          <Card title="Details">
            <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
              <div><span className="text-muted">Repository:</span> {app.repo_url || '-'}</div>
              <div><span className="text-muted">Health Path:</span> {app.health_path || '-'}</div>
              <div><span className="text-muted">Domain:</span> {app.domain || '-'} {app.ssl ? <span className="badge badge-success">HTTPS</span> : app.domain ? <span className="badge badge-warning">HTTP</span> : null}</div>
              <div><span className="text-muted">Created:</span> {app.registered_at ? formatDate(app.registered_at) : '-'}</div>
            </div>
          </Card>
          <Card title="Quick Actions">
            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              {can('app.deploy', decodedName) && <button className="btn btn-primary" onClick={triggerDeploy}>Trigger Deploy</button>}
              <button className="btn btn-outline" onClick={() => setTab('domains')}>{can('app.manage', decodedName) ? 'Manage Domains' : 'View Domains'}</button>
              {can('app.env.read', decodedName) && <button className="btn btn-outline" onClick={() => setTab('env')}>Environment Variables</button>}
              {!can('app.deploy', decodedName) && <span className="text-sm text-muted">You can look at this app but not change it.</span>}
            </div>
          </Card>
        </>
      )}

      {tab === 'deployments' && (
        <Card title="Deployments">
          {deployments.length === 0 ? (
            <p className="text-muted">No deployments yet.</p>
          ) : (
            deployments.map(d => {
              const depId = d.deployment_id || d.id
              const depState = d.state || d.status || 'pending'
              const durSec = d.created_at && d.updated_at ? Math.max(0, Math.round((new Date(d.updated_at) - new Date(d.created_at)) / 1000)) : null
              const sha = d.commit_hash || d.commit || ''
              const shortSha = sha && sha !== 'HEAD' && sha !== 'initial-import' && sha !== 'rollback' ? sha.slice(0, 7) : sha
              return (
              <Link
                key={depId}
                href={`/dashboard/apps/${encodeURIComponent(decodedName)}/deployments/${encodeURIComponent(depId)}`}
                className="app-card"
                style={{ marginBottom: 'var(--space-2)' }}
              >
                <div className="app-card-info" style={{ flex: 1, display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
                    <StatusBadge status={depState} />
                    {d.active && <span className="badge badge-success">LIVE</span>}
                    <span className="text-mono">{d.branch || 'main'}</span>
                    {shortSha && <span className="badge badge-default text-mono">{shortSha}</span>}
                    {d.pusher && <span className="text-xs text-muted">by <strong>{d.pusher}</strong></span>}
                    {d.target_deployment_id && <span className="text-xs text-muted">→ restored <code className="text-mono">{d.target_deployment_id}</code></span>}
                  </div>
                  <div className="text-xs text-muted" style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                    <code className="text-mono">{depId}</code>
                    <span>{d.created_at ? formatDate(d.created_at) : ''}</span>
                    {durSec !== null && <span>{durSec}s</span>}
                  </div>
                  {d.failure_reason && (
                    <div className="text-xs" style={{ color: 'var(--red, #ef4444)' }}>Reason: {d.failure_reason}</div>
                  )}
                </div>
                {can('app.deploy', decodedName) && depState === 'SUCCESS' && !d.active && (
                  <button className="btn btn-ghost btn-sm" onClick={(e) => { e.preventDefault(); rollback(depId) }}>
                    Rollback
                  </button>
                )}
              </Link>
              )
            })
          )}
        </Card>
      )}

      {tab === 'strategy' && <CanaryPanel repoName={decodedName} />}
      {tab === 'public' && <PublicUrl repoName={decodedName} />}
      {tab === 'versions' && <VersionList repoName={decodedName} />}
      {tab === 'logs' && <LogsTab repoName={decodedName} />}
      {tab === 'autopsies' && <AutopsyList repoName={decodedName} canCheck={can('app.admin', decodedName)} />}
      {tab === 'preflight' && (
        <PreflightReport
          repoName={decodedName}
          deploymentId={(deployments.find(d => d.branch !== 'rollback') || deployments[0])?.deployment_id || deployments[0]?.id}
          onAddVariable={(key) => { if (key) setEnvKey(key); setTab('env') }}
        />
      )}
      {tab === 'alerts' && <AlertSettings repoName={decodedName} />}
      {tab === 'access' && can('members.manage') && <AppAccess repoName={decodedName} />}
      {tab === 'security' && (
        <>
          <QuarantineButton repoName={decodedName} />
          <ChaosDrillButton repoName={decodedName} />
        </>
      )}

      {tab === 'env' && (
        <Card title="Environment Variables">
          {can('app.env.write', decodedName) && (
            <form onSubmit={saveEnvVar} style={{ display: 'flex', gap: 'var(--space-2)', marginBottom: 'var(--space-3)', flexWrap: 'wrap' }}>
              <input type="text" className="form-input" placeholder="KEY_NAME" value={envKey} onChange={e => setEnvKey(e.target.value)} style={{ flex: '1 1 160px' }} />
              <input type="password" className="form-input" placeholder="Value" value={envValue} onChange={e => setEnvValue(e.target.value)} style={{ flex: '2 1 220px' }} />
              <button type="submit" className="btn btn-primary btn-sm" disabled={envBusy || !envKey.trim()}>{envBusy ? 'Saving...' : 'Save'}</button>
            </form>
          )}
          {envError && <p className="text-danger text-sm" style={{ marginBottom: 'var(--space-2)' }}>{envError}</p>}
          {envVars.length === 0 ? (
            <p className="text-muted">No environment variables configured.</p>
          ) : (
            envVars.map(v => (
              <div key={v.key} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', padding: 'var(--space-2) 0', borderBottom: '1px solid var(--border)' }}>
                <code style={{ flex: 1 }}>{v.key}</code>
                <code className="text-muted">{v.value || '••••••••'}</code>
                {can('app.env.write', decodedName) && (
                  <button className="btn btn-ghost btn-sm" onClick={() => removeEnvVar(v.key)}>Delete</button>
                )}
              </div>
            ))
          )}
        </Card>
      )}

      {tab === 'domains' && (
        <Card title="Custom Domains">
          {domains.length === 0 && !app.domain ? (
            <p className="text-muted">No custom domains configured.</p>
          ) : (
            <>
              {app.domain && (
                <div className="app-card" style={{ cursor: 'default', marginBottom: 'var(--space-2)' }}>
                  <div className="app-card-info"><strong>{app.domain}</strong><span className="badge badge-success" style={{ marginLeft: 8 }}>Active</span></div>
                </div>
              )}
              {domains.map(d => (
                <div key={d.domain || d} className="app-card" style={{ cursor: 'default', marginBottom: 'var(--space-2)' }}>
                  <div className="app-card-info"><strong>{d.domain || d}</strong><span className={`badge badge-${d.verified ? 'success' : 'warning'}`}>{d.verified ? 'Verified' : 'Pending'}</span></div>
                </div>
              ))}
            </>
          )}
        </Card>
      )}

      {tab === 'settings' && (
        <Card title="App Settings">
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            <div className="form-group">
              <label className="form-label">Health Check Path</label>
              <input type="text" className="form-input" defaultValue={app.health_path || '/health'} />
            </div>
            <div className="form-group">
              <label className="form-label">Container Port</label>
              <input type="text" className="form-input" defaultValue={app.container_port || '3000'} />
            </div>
            {can('app.admin', decodedName) && <button className="btn btn-danger" style={{ justifySelf: 'start' }}>Delete App</button>}
          </div>
        </Card>
      )}
    </Layout>
  )
}
