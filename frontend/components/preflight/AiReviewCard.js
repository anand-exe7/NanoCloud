// AI Review (add-on 7). Renders report.ai_review as PLAIN TEXT only: the text comes from a model that read
// untrusted repository content, so it is never inserted as HTML and nothing acts on it automatically.
import { Badge } from '../ui'

const SEVERITY = { critical: 'danger', high: 'danger', medium: 'warning', low: 'info', info: 'default' }

export default function AiReviewCard({ review }) {
  if (!review) return null
  const note = <p className="text-xs text-muted">AI-generated and advisory only. Please verify before acting on it. It never blocks a deploy.</p>

  if (review.status !== 'ok') {
    return (
      <div style={{ marginTop: 'var(--space-3)' }}>
        <strong>AI review</strong>
        <p className="text-muted text-sm">
          {review.status === 'skipped' ? `Skipped${review.reason ? `: ${review.reason}` : ''}.` : 'AI review unavailable for this deploy.'}
        </p>
        {note}
      </div>
    )
  }

  const findings = Array.isArray(review.findings) ? review.findings : []
  return (
    <div style={{ marginTop: 'var(--space-3)' }}>
      <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>AI review</strong>
        <Badge variant="info">{review.model || 'model'}</Badge>
        {review.cached && <Badge variant="default">cached</Badge>}
      </div>
      {review.summary && <p className="text-sm" style={{ whiteSpace: 'pre-wrap' }}>{review.summary}</p>}
      {findings.length === 0 ? (
        <p className="text-muted text-sm">No issues were reported.</p>
      ) : findings.map((f, i) => (
        <div key={i} style={{ padding: 'var(--space-2) 0', borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            <Badge variant={SEVERITY[String(f.severity).toLowerCase()] || 'default'}>{String(f.severity || 'info')}</Badge>
            <span className="text-mono text-xs">{f.file}{f.line ? `:${f.line}` : ''}</span>
          </div>
          <div className="text-sm" style={{ whiteSpace: 'pre-wrap' }}>{f.issue}</div>
          {f.fix && <div className="text-sm text-muted" style={{ whiteSpace: 'pre-wrap' }}>Suggested fix: {f.fix}</div>}
        </div>
      ))}
      <p className="text-xs text-muted">
        {review.files_reviewed != null ? `${review.files_reviewed} file(s) reviewed` : ''}
        {review.truncated ? ' (some files were left out to keep the review small)' : ''}
      </p>
      {note}
    </div>
  )
}
