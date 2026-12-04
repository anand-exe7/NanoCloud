import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Layout from '../../../../../components/Layout'
import { Card, PageHeader, StatusBadge, LoadingState, Terminal } from '../../../../../components/ui'
import api from '../../../../../lib/api'
import { useGuard } from '../../../../../lib/AuthContext'
import { formatDate } from '../../../../../lib/utils'

export default function DeploymentDetailPage() {
  useGuard()
  const router = useRouter()
  const { name, id } = router.query
  const [deployment, setDeployment] = useState(null)
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const eventSourceRef = useRef(null)

  const decodedName = name ? decodeURIComponent(name) : ''
  const decodedId = id || ''

  useEffect(() => {
    if (!decodedId) return
    Promise.all([
      api.getDeployment(decodedId).catch(() => null),
      api.getDeploymentLogs(decodedId).catch(() => null),
    ]).then(([data, logData]) => {
      setDeployment(data)
      if (Array.isArray(logData?.logs)) setLogs(logData.logs)
      setLoading(false)
    })
  }, [decodedId])

  useEffect(() => {
    if (!decodedId || !decodedName) return
    // Connect to SSE stream for live logs
    const token = api.token
    if (!token) return
    const url = `${process.env.NEXT_PUBLIC_API_URL || ''}/deployments/${encodeURIComponent(decodedId)}/logs/stream?token=${encodeURIComponent(token)}`
    
    const es = new EventSource(url)
    eventSourceRef.current = es

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        if (data.line || data.log) {
          setLogs(prev => [...prev, data.line || data.log])
        }
        if (data.state || data.status) {
          setDeployment(prev => prev ? { ...prev, state: data.state || data.status } : prev)
        }
      } catch (e) {
        setLogs(prev => [...prev, event.data])
      }
    }

    es.onerror = () => {
      es.close()
    }

    return () => {
      es.close()
    }
  }, [decodedId, decodedName])

  if (loading) return <Layout title="Deployment"><LoadingState /></Layout>
  if (!deployment && !loading) return <Layout title="Deployment"><PageHeader title="Deployment Not Found" /><p className="text-muted">This deployment does not exist.</p></Layout>

  return (
    <Layout title="Deployment">
      <PageHeader title={`Deployment ${(deployment?.commit_hash || decodedId).slice(0, 7)}`}>
        <Link href={`/dashboard/apps/${encodeURIComponent(decodedName)}`} className="btn btn-ghost btn-sm">Back to App</Link>
      </PageHeader>

      <Card title="Details">
        <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
          <div><span className="text-muted">Deployment ID:</span> <code className="text-mono">{deployment?.deployment_id || decodedId}</code></div>
          <div><span className="text-muted">Status:</span> <StatusBadge status={deployment?.state || deployment?.status || 'pending'} /></div>
          <div><span className="text-muted">App:</span> {decodedName}</div>
          <div><span className="text-muted">Branch:</span> <code className="text-mono">{deployment?.branch || '-'}</code></div>
          <div><span className="text-muted">Commit:</span> <code className="text-mono">{deployment?.commit_hash || deployment?.commit || '-'}</code></div>
          <div><span className="text-muted">Triggered by:</span> {deployment?.pusher || '-'}</div>
          {deployment?.target_deployment_id && (
            <div><span className="text-muted">Restored deployment:</span> <code className="text-mono">{deployment.target_deployment_id}</code></div>
          )}
          {deployment?.autopsy_id && (
            <div>
              <span className="text-muted">Triggered by autopsy:</span>{' '}
              <Link href={`/dashboard/apps/${encodeURIComponent(decodedName)}/autopsy?id=${encodeURIComponent(deployment.autopsy_id)}`} className="text-mono">
                {deployment.autopsy_id}
              </Link>
            </div>
          )}
          <div>
            <span className="text-muted">Started:</span> {deployment?.created_at ? formatDate(deployment.created_at) : '-'}
            {deployment?.updated_at && deployment?.created_at && (
              <span className="text-muted"> · Updated: {formatDate(deployment.updated_at)} ({Math.max(0, Math.round((new Date(deployment.updated_at) - new Date(deployment.created_at)) / 1000))}s)</span>
            )}
          </div>
          {deployment?.failure_reason && (
            <div style={{ color: 'var(--red, #ef4444)' }}><strong>Failure reason:</strong> {deployment.failure_reason}</div>
          )}
        </div>
      </Card>

      <Card title="Build Log">
        <div style={{ maxHeight: 400, overflow: 'auto' }}>
          <Terminal lines={logs} id="deployment-log" />
        </div>
      </Card>
    </Layout>
  )
}
