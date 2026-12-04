// OWNER: Anand | docs/ADDONS.md §2 — Quarantine / incident mode
// SKELETON: not imported anywhere yet. Add to frontend/pages/dashboard/apps/[name].js.
//
// Props: { repoName, quarantined, onChange }
// Show: a red "Quarantine" button with a confirm dialog that explains the app will be cut off and
// paused; when quarantined, a red "Quarantined" banner, a download link for the evidence bundle
// (GET /apps/:repo/quarantine/evidence) and a Release button (POST .../quarantine/release).

export default function QuarantineButton({ repoName, quarantined, onChange }) {
  return null
}
