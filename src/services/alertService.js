// OWNER: Anand | PLAN: docs/PLAN.md — Alerts, hours 6–9
// STUB: not wired into the app. Will replace sendAlertWebhook() in deploymentService.js.

function notImplemented(name) {
  throw new Error(`alertService.${name}: not implemented`);
}

/** Per-app alert channel settings: { slack_url, discord_url, enabled_events: [] }. */
function getAlertSettings(repoName) {
  return notImplemented('getAlertSettings');
}

function saveAlertSettings(repoName, settings) {
  return notImplemented('saveAlertSettings');
}

/**
 * Send the crash alert: "v14 crashed 40s after deploy: <reason>. <files> changed. Rolled back to v13."
 * Include the autopsy page link and the signed one-click rollback link.
 */
function sendCrashAlert(autopsy) {
  return notImplemented('sendCrashAlert');
}

/** Failed / rolled-back deployment alert (replaces the old raw webhook). */
function sendDeploymentAlert(deployment) {
  return notImplemented('sendDeploymentAlert');
}

/** Send a test message to the configured channels. */
function sendTestAlert(repoName) {
  return notImplemented('sendTestAlert');
}

module.exports = { getAlertSettings, saveAlertSettings, sendCrashAlert, sendDeploymentAlert, sendTestAlert };
