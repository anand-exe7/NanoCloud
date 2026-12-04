// OWNER: Anand | PLAN: docs/PLAN.md — USP 3 (Safe Rollout) UI, hours 3–6
// STUB: not imported anywhere yet. Data from GET /apps/:repo/versions.
//
// Props: { repoName, versions, onRollback }
// Show: deployed versions with commit, time, and a "warm" badge for instant rollback;
// a Roll Back button per row calling POST /apps/:repo/deployments/:id/rollback.

export default function VersionList({ repoName, versions, onRollback }) {
  return null
}
