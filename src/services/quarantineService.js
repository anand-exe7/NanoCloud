// OWNER: Vinoth (backend) | docs/ADDONS.md §2 — Quarantine / incident mode
// SKELETON: not implemented and not wired into the app. Called by src/routes/quarantine.js.
//
// Marker file for the monitor (bash): repos/<app>/quarantined.txt (monitor.sh and start-monitors.sh
// must skip an app while it exists). Evidence goes to repos/<app>/quarantine/<timestamp>/.

function notImplemented(name) {
  throw new Error(`quarantineService.${name}: not implemented`);
}

/**
 * Quarantine an app: save evidence first, then cut its network and pause it, turn off its restart
 * policy, write the marker file, add an audit entry and send an alert.
 * Returns { quarantined_at, evidence_dir }.
 */
function quarantine(repoName, { reason, userId } = {}) {
  return notImplemented('quarantine');
}

/** Reverse a quarantine (reconnect network, unpause, restore restart policy, remove the marker). */
function release(repoName, { userId } = {}) {
  return notImplemented('release');
}

/** Returns { quarantined, since, reason, evidence_dir }. */
function getStatus(repoName) {
  return notImplemented('getStatus');
}

/**
 * Save docker logs, docker diff, docker top, docker inspect and a stats snapshot into `dir`.
 * Returns the list of files written.
 */
function saveEvidence(repoName, dir) {
  return notImplemented('saveEvidence');
}

module.exports = { quarantine, release, getStatus, saveEvidence };
