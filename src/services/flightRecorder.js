// OWNER: Mirudull | PLAN: docs/PLAN.md — USP 1 (Flight Recorder)
// Autopsy contract: docs/PLAN.md §3.
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { getDb } = require('../db');
const { validateRepoName } = require('../middleware/validateInput');
const { createDeployment } = require('../models/deployment');
const appConfigService = require('./appConfigService');
const deploymentService = require('./deploymentService');
const monitoringService = require('./monitoringService');
const pipelineService = require('./pipelineService');
const runtimeLogService = require('./runtimeLogService');
const safeRollout = require('./safeRollout');
const alertService = require('./alertService');
const failurePlaybooks = require('./failurePlaybooks');
const logger = require('./loggerService');

const RESTART_LOOP_THRESHOLD = 3;
const VALID_REASONS = new Set(['oom', 'exit_code', 'restart_loop', 'health_fail']);
const SHA_RE = /^[0-9a-f]{4,40}$/i;

function parseJson(raw, fallback) {
  try { return JSON.parse(raw); } catch { return fallback; }
}

function rowToAutopsy(row) {
  if (!row) return null;
  return {
    id: row.id,
    deployment_id: row.deployment_id || null,
    repo_name: row.repo_name,
    detected_at: row.detected_at,
    reason: row.reason,
    exit_code: row.exit_code === undefined ? null : row.exit_code,
    oom_killed: Boolean(row.oom_killed),
    drill: Boolean(row.drill),
    log_tail: parseJson(row.log_tail, []),
    metrics: parseJson(row.metrics, { cpu_percent: 0, mem_percent: 0, samples: [] }),
    commit: parseJson(row.commit_info, { bad: null, good: null, changed_files: [], diff_stat: '' }),
    rolled_back_to: row.rolled_back_to || null,
    rollback_status: row.rollback_status || 'none',
    alert_sent: Boolean(row.alert_sent),
    suggestions: parseJson(row.suggestions, []),
  };
}

/**
 * Inspect the app's live container. Return null if healthy, otherwise
 * { reason: 'oom'|'exit_code'|'restart_loop'|'health_fail', exit_code, oom_killed }.
 */
function detectCrash(repoName, opts = {}) {
  if (!validateRepoName(repoName)) throw new Error('Invalid repository name');
  const activeFile = path.join(config.REPOS_BASE_PATH, repoName, 'active_container.txt');
  if (!fs.existsSync(activeFile)) return null;

  const container = runtimeLogService.getContainerName(repoName);
  if (!container || container.endsWith('-candidate')) return null;

  const res = cp.spawnSync('docker', ['inspect', '--format', '{{json .State}}\t{{.RestartCount}}', container], {
    timeout: 5000,
    encoding: 'utf8',
  });
  if (res.error || res.status !== 0) {
    return opts.healthFailed ? { reason: 'health_fail', exit_code: null, oom_killed: false } : null;
  }

  const [stateJson, restartStr] = (res.stdout || '').trim().split('\t');
  const state = parseJson(stateJson, null);
  if (!state) return null;
  const restartCount = parseInt(restartStr, 10) || 0;
  const exitCode = typeof state.ExitCode === 'number' ? state.ExitCode : null;

  if (state.OOMKilled || exitCode === 137) {
    return { reason: 'oom', exit_code: exitCode ?? 137, oom_killed: true };
  }
  if (state.Status === 'restarting' || state.Restarting || restartCount >= RESTART_LOOP_THRESHOLD) {
    return { reason: 'restart_loop', exit_code: exitCode, oom_killed: false };
  }
  if (state.Running === false) {
    return { reason: 'exit_code', exit_code: exitCode, oom_killed: false };
  }
  if (opts.healthFailed) {
    return { reason: 'health_fail', exit_code: 0, oom_killed: false };
  }
  return null;
}

function getCommitInfo(repoName, deploymentId) {
  const deps = deploymentService.listByApp(repoName).filter((d) => d.branch !== 'rollback');
  const current = deploymentId ? deps.find((d) => d.deployment_id === deploymentId) : deps[0];
  const bad = current?.commit_hash || null;
  const prev = deps.find((d) => d.state === 'SUCCESS' && d.deployment_id !== current?.deployment_id && (!bad || d.commit_hash !== bad))
    || deps.find((d) => d.state === 'SUCCESS' && d.deployment_id !== current?.deployment_id);
  const good = prev?.commit_hash || null;

  const info = { bad, good, changed_files: [], diff_stat: '' };
  const sourceDir = path.join(config.REPOS_BASE_PATH, repoName, 'source');
  if (!good || !bad || !SHA_RE.test(good) || !SHA_RE.test(bad) || !fs.existsSync(sourceDir)) {
    return info;
  }

  const filesRes = cp.spawnSync('git', ['-C', sourceDir, 'diff', '--name-only', `${good}..${bad}`], { timeout: 5000, encoding: 'utf8' });
  if (!filesRes.error && filesRes.status === 0 && filesRes.stdout) {
    info.changed_files = filesRes.stdout.replace(/\r\n/g, '\n').split('\n').filter(Boolean);
  }
  const statRes = cp.spawnSync('git', ['-C', sourceDir, 'diff', '--stat', `${good}..${bad}`], { timeout: 5000, encoding: 'utf8' });
  if (!statRes.error && statRes.status === 0 && statRes.stdout) {
    info.diff_stat = statRes.stdout.trim();
  }
  return info;
}

function getMetricsSnapshot(repoName) {
  // shortcut: captures point-in-time stats at crash time (no rolling history buffer), upgrade when monitoring history is added
  const container = runtimeLogService.getContainerName(repoName);
  try {
    const match = monitoringService.getContainerMetrics().find((c) => c.name === container);
    if (match) {
      return { cpu_percent: match.cpu_percent, mem_percent: match.mem_percent, samples: [] };
    }
  } catch {}
  return { cpu_percent: 0, mem_percent: 0, samples: [] };
}

/**
 * Build a full autopsy object: reason, log_tail (redacted via logRedaction),
 * metrics, and commit diff (bad vs last good). Does not save.
 */
function captureAutopsy(repoName, deploymentId, crashInfo = {}) {
  if (!validateRepoName(repoName)) throw new Error('Invalid repository name');
  let resolvedDeploymentId = deploymentId || null;
  if (!resolvedDeploymentId) {
    const latest = deploymentService.listByApp(repoName).find((d) => d.branch !== 'rollback');
    resolvedDeploymentId = latest?.deployment_id || null;
  }

  const reason = VALID_REASONS.has(crashInfo.reason) ? crashInfo.reason : 'exit_code';
  return {
    id: `aut_${crypto.randomBytes(8).toString('hex')}`,
    deployment_id: resolvedDeploymentId,
    repo_name: repoName,
    detected_at: new Date().toISOString(),
    reason,
    exit_code: crashInfo.exit_code === undefined ? null : crashInfo.exit_code,
    oom_killed: Boolean(crashInfo.oom_killed),
    drill: Boolean(crashInfo.drill),
    log_tail: runtimeLogService.getRecentLogs(repoName, 200),
    metrics: getMetricsSnapshot(repoName),
    commit: getCommitInfo(repoName, resolvedDeploymentId),
    rolled_back_to: null,
    rollback_status: 'none',
    alert_sent: false,
    suggestions: [],
  };
}

/** Persist the autopsy in SQLite. Returns the saved record with its id. */
function saveAutopsy(autopsy) {
  const db = getDb();
  const record = Object.assign({
    id: `aut_${crypto.randomBytes(8).toString('hex')}`,
    detected_at: new Date().toISOString(),
    reason: 'exit_code',
    exit_code: null,
    oom_killed: false,
    drill: false,
    log_tail: [],
    metrics: { cpu_percent: 0, mem_percent: 0, samples: [] },
    commit: { bad: null, good: null, changed_files: [], diff_stat: '' },
    rolled_back_to: null,
    rollback_status: 'none',
    alert_sent: false,
    suggestions: [],
  }, autopsy);

  db.prepare(`
    INSERT OR REPLACE INTO autopsies (
      id, deployment_id, repo_name, detected_at, reason, exit_code, oom_killed, drill,
      log_tail, metrics, commit_info, rolled_back_to, rollback_status, alert_sent, suggestions
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    record.id,
    record.deployment_id || null,
    record.repo_name,
    record.detected_at,
    record.reason,
    record.exit_code === undefined ? null : record.exit_code,
    record.oom_killed ? 1 : 0,
    record.drill ? 1 : 0,
    JSON.stringify(record.log_tail || []),
    JSON.stringify(record.metrics || {}),
    JSON.stringify(record.commit || {}),
    record.rolled_back_to || null,
    record.rollback_status || 'none',
    record.alert_sent ? 1 : 0,
    JSON.stringify(record.suggestions || []),
  );
  return getAutopsy(record.id);
}

function updateAutopsy(id, patch) {
  const current = getAutopsy(id);
  if (!current) return null;
  return saveAutopsy(Object.assign(current, patch));
}

function getAutopsy(id) {
  if (!id || typeof id !== 'string') return null;
  const row = getDb().prepare('SELECT * FROM autopsies WHERE id = ?').get(id);
  return rowToAutopsy(row);
}

function listAutopsies(repoName) {
  if (!validateRepoName(repoName)) throw new Error('Invalid repository name');
  const rows = getDb()
    .prepare('SELECT * FROM autopsies WHERE repo_name = ? ORDER BY detected_at DESC, rowid DESC')
    .all(repoName);
  return rows.map(rowToAutopsy);
}

function findRollbackTarget(repoName, badDeploymentId) {
  try {
    const versions = safeRollout.listVersions(repoName)
      .filter((v) => v.deployment_id !== badDeploymentId && v.image_available !== false);
    const preferred = versions.find((v) => v.previous) || versions.find((v) => !v.active) || versions[0];
    if (preferred) return { deployment_id: preferred.deployment_id, commit_hash: preferred.commit_hash };
  } catch {}
  const prevFile = path.join(config.REPOS_BASE_PATH, repoName, 'previous_image.txt');
  if (fs.existsSync(prevFile) && fs.readFileSync(prevFile, 'utf8').trim()) {
    return { deployment_id: null, commit_hash: null };
  }
  return null;
}

/**
 * Full flow on a detected crash:
 * capture -> save -> trigger rollback -> alertService.sendCrashAlert(autopsy).
 */
function handleCrash(repoName, deploymentId, crashInfo) {
  const info = crashInfo || detectCrash(repoName);
  if (!info) return null;

  const autopsy = captureAutopsy(repoName, deploymentId, info);
  // Failure Playbooks (Add-on 4) may still be a stub; never block crash recovery.
  try {
    const suggestions = failurePlaybooks.diagnose(autopsy);
    if (Array.isArray(suggestions)) autopsy.suggestions = suggestions;
  } catch {}

  const target = findRollbackTarget(repoName, autopsy.deployment_id);
  if (target) {
    autopsy.rolled_back_to = target.deployment_id;
    autopsy.rollback_status = 'pending';
  }

  let saved = saveAutopsy(autopsy);

  if (target) {
    const appCfg = appConfigService.getAppConfig(repoName) || {};
    const rbDeployment = createDeployment({
      repo_name: repoName,
      branch: 'rollback',
      commit_hash: target.commit_hash || null,
      pusher: saved.drill ? 'chaos-drill' : 'flight-recorder',
      timestamp: Date.now().toString(),
    });
    rbDeployment.state = 'ROLLING_BACK';
    deploymentService.create(rbDeployment);

    pipelineService.triggerRollback(
      repoName,
      rbDeployment.deployment_id,
      appCfg.host_port || 3000,
      appCfg.container_port || 3000,
      appCfg.health_path || '/health',
      target.deployment_id || undefined,
      (ok) => {
        try { updateAutopsy(saved.id, { rollback_status: ok ? 'success' : 'failed' }); } catch {}
      },
    );
  }

  // alertService is owned by Anand and may still be a stub; fail open so rollback always runs.
  try {
    const res = alertService.sendCrashAlert(saved);
    if (res && typeof res.then === 'function') {
      res.then(() => { try { updateAutopsy(saved.id, { alert_sent: true }); } catch {} }).catch(() => {});
    } else {
      saved = updateAutopsy(saved.id, { alert_sent: true });
    }
  } catch (err) {
    logger.log(repoName, 'WARN', saved.deployment_id || '-', `Crash alert skipped: ${err.message}`);
  }

  logger.log(repoName, 'WARN', saved.deployment_id || '-', `Crash autopsy ${saved.id} recorded (reason=${saved.reason}, rollback=${saved.rollback_status})`);
  return saved;
}

module.exports = {
  detectCrash,
  captureAutopsy,
  saveAutopsy,
  updateAutopsy,
  getAutopsy,
  listAutopsies,
  handleCrash,
};
