// OWNER: Anand | docs/ADDONS.md §7 — AI Review
// SKELETON: not imported anywhere yet. Render inside PreflightReport when report.ai_review exists.
//
// Props: { review }   review = { status, model, findings: [{ severity, file, line, issue, fix }] }
// Show: an "AI-generated, please verify" note, findings grouped by severity with file:line, and
// "AI review unavailable" when status is not 'ok'. Render all text as PLAIN TEXT (never HTML):
// the findings come from a model that read untrusted repository content.

export default function AiReviewCard({ review }) {
  return null
}
