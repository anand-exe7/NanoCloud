// OWNER: Mirudull | PLAN: docs/PLAN.md — USP 1 (Flight Recorder), hours 1–5
// STUB: not wired into the app. Replace each body; keep the signatures.

function notImplemented(name) {
  throw new Error(`runtimeLogService.${name}: not implemented`);
}

/** Last `tail` lines of the running app's container logs (`docker logs --tail`). Returns string[]. */
function getRecentLogs(repoName, tail = 200) {
  return notImplemented('getRecentLogs');
}

/**
 * Stream live container logs to an SSE response (`docker logs -f`).
 * Must close the child process when the client disconnects. Returns a stop() function.
 */
function streamLogs(repoName, res) {
  return notImplemented('streamLogs');
}

module.exports = { getRecentLogs, streamLogs };
