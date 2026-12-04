// OWNER: Anand | PLAN: docs/PLAN.md — Stretch: Auto Status Page
// STUB: not wired into the app. Only build if the hour-9 checkpoint is green.

function notImplemented(name) {
  throw new Error(`statusPageService.${name}: not implemented`);
}

/**
 * Public data for GET /status/:repo:
 * { repo_name, status: 'up'|'degraded'|'down', uptime_percent, recent_deployments: [], incidents: [] }.
 * Incidents come from autopsies. Never expose logs, env vars or internal ids.
 */
function getPublicStatus(repoName) {
  return notImplemented('getPublicStatus');
}

module.exports = { getPublicStatus };
