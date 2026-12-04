// OWNER: Vinoth | docs/ADDONS.md §6 — Chaos Drill
// SKELETON: not implemented and not wired into the app. Called by src/routes/chaos.js.
// Switch: CHAOS_DRILL=1. Depends on Mirudull's crash detection (the autopsy is marked drill: true).

function notImplemented(name) {
  throw new Error(`chaosService.${name}: not implemented`);
}

/**
 * Safety checks: owner/admin, no deploy in progress, not rate limited (about one per 10 minutes).
 * Returns { allowed, reason }.
 */
function canRunDrill(repoName, user) {
  return notImplemented('canRunDrill');
}

/** Kill the app container (docker kill) and record the start. Returns { drill_id, killed_at }. */
function runDrill(repoName, user) {
  return notImplemented('runDrill');
}

/**
 * Timeline of a drill: { drill_id, killed_at, detected_at, recovered_at, detection_seconds,
 * recovery_seconds, autopsy_id }.
 */
function getDrill(drillId) {
  return notImplemented('getDrill');
}

module.exports = { canRunDrill, runDrill, getDrill };
