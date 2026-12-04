// OWNER: Anand | docs/ADDONS.md §6 — Chaos Drill
// SKELETON: not imported anywhere yet. Add to frontend/pages/dashboard/apps/[name].js.
//
// Props: { repoName, onFinished }
// Show: a "Test my recovery" button with a confirm dialog that says the app WILL be down for the
// recovery time; then a live timeline polled from GET /apps/:repo/chaos/:drillId:
// killed -> detected after N s -> recovered after M s, with the measured recovery time.

export default function ChaosDrillButton({ repoName, onFinished }) {
  return null
}
