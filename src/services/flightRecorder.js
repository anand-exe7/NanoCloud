// OWNER: Mirudull | PLAN: docs/PLAN.md — USP 1 (Flight Recorder), hours 1–12
// STUB: not wired into the app. Autopsy shape is defined in docs/PLAN.md §3.

function notImplemented(name) {
  throw new Error(`flightRecorder.${name}: not implemented`);
}

/**
 * Inspect the app's container. Return null if healthy, otherwise
 * { reason: 'oom'|'exit_code'|'restart_loop'|'health_fail', exit_code, oom_killed }.
 */
function detectCrash(repoName) {
  return notImplemented('detectCrash');
}

/**
 * Build a full autopsy object: reason, log_tail (redacted via logRedaction),
 * metrics, and commit diff (bad vs last good). Does not save.
 */
function captureAutopsy(repoName, deploymentId, crashInfo) {
  return notImplemented('captureAutopsy');
}

/** Persist the autopsy (new SQLite table + migration). Returns the saved record with its id. */
function saveAutopsy(autopsy) {
  return notImplemented('saveAutopsy');
}

function getAutopsy(id) {
  return notImplemented('getAutopsy');
}

function listAutopsies(repoName) {
  return notImplemented('listAutopsies');
}

/**
 * Full flow on a detected crash:
 * capture -> save -> trigger rollback -> alertService.sendCrashAlert(autopsy).
 */
function handleCrash(repoName, deploymentId, crashInfo) {
  return notImplemented('handleCrash');
}

module.exports = { detectCrash, captureAutopsy, saveAutopsy, getAutopsy, listAutopsies, handleCrash };
