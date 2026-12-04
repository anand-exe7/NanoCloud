// OWNER: Anand | docs/PLAN.md — Auto Status Page
//
// Public data for GET /status/:repo. Opt-in per app (alerts.json: status_page_public), off by default.
// Exposes ONLY: a status word, recent deployment states + dates, and incident summaries from autopsies.
// Never logs, env vars, commit hashes, image names or internal ids.
//
// Honest limit: Sentinel does not keep a history of health-check samples, so there is no real uptime
// percentage. `uptime_percent` is null and the page reports incident counts instead.

const alertService = require('./alertService');
const flightRecorder = require('./flightRecorder');
const deploymentService = require('./deploymentService');
const { validateRepoName } = require('../middleware/validateInput');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const REASON_TEXT = {
  oom: 'ran out of memory',
  exit_code: 'exited unexpectedly',
  restart_loop: 'kept restarting',
  health_fail: 'stopped answering health checks',
};

function publicDeploymentState(state) {
  if (!state) return 'unknown';
  if (state === 'ROLLED_BACK') return 'rolled_back';
  if (state.startsWith('FAILED')) return 'failed';
  if (['DEPLOYED', 'HEALTHY', 'VERIFIED', 'SUCCESS', 'LIVE', 'MONITORING'].includes(state)) return 'succeeded';
  return 'in_progress';
}

/**
 * { repo_name, status: 'up'|'degraded'|'down', uptime_percent: null, incidents_30d, recent_deployments: [], incidents: [] }
 * Returns null when the app has not opted in (the route answers 404, so a private app is not even confirmed to exist).
 */
function getPublicStatus(repoName) {
  if (!validateRepoName(repoName)) return null;
  if (!alertService.getAlertSettings(repoName).status_page_public) return null;

  const now = Date.now();
  const autopsies = flightRecorder.listAutopsies(repoName).filter((a) => !a.drill);
  const incidents = autopsies.slice(0, 20).map((a) => ({
    at: a.detected_at,
    summary: `The app ${REASON_TEXT[a.reason] || 'had a problem'}.`,
    recovered: a.rollback_status === 'success',
  }));

  const latest = autopsies[0];
  const age = latest ? now - new Date(latest.detected_at).getTime() : Infinity;
  let status = 'up';
  if (latest && age < HOUR && latest.rollback_status !== 'success') status = 'down';
  else if (latest && age < DAY) status = 'degraded';

  const deployments = deploymentService.listByApp(repoName).slice(0, 10).map((d) => ({
    at: d.created_at,
    state: publicDeploymentState(d.state),
  }));

  return {
    repo_name: repoName,
    status,
    uptime_percent: null,
    incidents_30d: autopsies.filter((a) => now - new Date(a.detected_at).getTime() < 30 * DAY).length,
    recent_deployments: deployments,
    incidents,
    generated_at: new Date(now).toISOString(),
  };
}

module.exports = { getPublicStatus };
