// Canary deployment API (docs/ROADMAP_ROUND2.md). Who may call what is decided in services/policy.js.
//
//   GET  /apps/:repoName/strategy          the deploy strategy (standard or canary) and its settings
//   PUT  /apps/:repoName/strategy          change it (app.manage)
//   GET  /apps/:repoName/canary            the running or last rollout, its history, and whether canary can run here
//   POST /apps/:repoName/canary/promote    promote the new version now (app.deploy)
//   POST /apps/:repoName/canary/abort      abort and keep the stable version (app.deploy)
//   POST /apps/:repoName/canary/begin      called by scripts/deploy.sh with the pipeline API key only
//   POST /apps/:repoName/bluegreen/switch  { to: 'blue' | 'green' } move all traffic instantly (app.deploy)

const express = require('express');
const fs = require('fs');
const path = require('path');
const authMiddleware = require('../middleware/authMiddleware');
const { apiRateLimiter } = require('../middleware/rateLimiter');
const config = require('../config');
const canaryService = require('../services/canaryService');
const trafficService = require('../services/trafficService');
const auditLogService = require('../services/auditLogService');

const router = express.Router();

const STATUS_BY_CODE = { INVALID: 400, NOT_RUNNING: 409, BUSY: 409, NO_CANARY: 502 };

function fail(res, err) {
  if (err instanceof canaryService.CanaryError) return res.status(STATUS_BY_CODE[err.code] || 400).json({ message: err.message });
  return res.status(500).json({ message: 'Canary operation failed' });
}

/** Can this app be split? It needs an nginx config with the Sentinel upstream block (written by nginx-config.sh). */
function readiness(repoName) {
  let confPath = '';
  try { confPath = fs.readFileSync(path.join(config.REPOS_BASE_PATH, repoName, 'nginx_conf.txt'), 'utf8').trim(); } catch { /* none */ }
  if (!confPath) return { ok: false, reason: 'This app has no domain yet. Canary splits traffic through nginx, so deploy it once with a domain first.' };
  if (!trafficService.inspectConfig(confPath)) return { ok: false, reason: 'The nginx configuration is from an older version of Sentinel. Deploy once more and it will be regenerated.' };
  return { ok: true, reason: null };
}

router.get('/apps/:repoName/strategy', authMiddleware, apiRateLimiter, (req, res) => {
  try { res.json(canaryService.getStrategy(req.params.repoName)); } catch (err) { fail(res, err); }
});

router.put('/apps/:repoName/strategy', authMiddleware, apiRateLimiter, (req, res) => {
  try {
    const saved = canaryService.setStrategy(req.params.repoName, req.body);
    auditLogService.log(req.user, 'canary.strategy', 'app', req.params.repoName, { strategy: saved.strategy, steps: saved.steps });
    res.json({ ...saved, ready: readiness(req.params.repoName) });
  } catch (err) { fail(res, err); }
});

router.get('/apps/:repoName/canary', authMiddleware, apiRateLimiter, (req, res) => {
  try { res.json({ ...canaryService.getStatus(req.params.repoName), ready: readiness(req.params.repoName) }); } catch (err) { fail(res, err); }
});

router.post('/apps/:repoName/canary/promote', authMiddleware, apiRateLimiter, async (req, res) => {
  try { res.json(await canaryService.promote(req.params.repoName, req.user)); } catch (err) { fail(res, err); }
});

router.post('/apps/:repoName/canary/abort', authMiddleware, apiRateLimiter, async (req, res) => {
  const reason = req.body && typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
  try { res.json(await canaryService.abort(req.params.repoName, reason, req.user)); } catch (err) { fail(res, err); }
});

// The pipeline (scripts/deploy.sh) announces a canary that is already running and healthy.
router.post('/apps/:repoName/canary/begin', authMiddleware, apiRateLimiter, async (req, res) => {
  if (req.user.id !== 0) return res.status(403).json({ message: 'Only the pipeline API key can start a canary' });
  try { res.status(201).json(await canaryService.begin(req.params.repoName, req.body, null)); } catch (err) { fail(res, err); }
});

router.post('/apps/:repoName/bluegreen/switch', authMiddleware, apiRateLimiter, async (req, res) => {
  try { res.json(await canaryService.switchTraffic(req.params.repoName, (req.body || {}).to, req.user)); } catch (err) { fail(res, err); }
});

module.exports = router;
