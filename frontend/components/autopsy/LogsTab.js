// OWNER: Anand | PLAN: docs/PLAN.md — runtime logs UI, hours 3–6
// STUB: not imported anywhere yet. Add as a tab on frontend/pages/dashboard/apps/[name].js.
//
// Props: { repoName }
// Show: recent lines from GET /apps/:repo/logs?tail=200, then live lines from the
// SSE stream GET /apps/:repo/logs/stream. Auto-scroll, pause, and clear controls.

export default function LogsTab({ repoName }) {
  return null
}
