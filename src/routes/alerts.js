// OWNER: Anand | docs/PLAN.md — Alerts and public status page
//
//   GET  /apps/:repoName/alerts        channel settings (webhook URLs are masked)
//   PUT  /apps/:repoName/alerts        save settings (owner or admin only)
//   POST /apps/:repoName/alerts/test   send a test message (owner or admin only)
//   GET  /status/:repoName             PUBLIC status page data; 404 unless the app opted in

const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { apiRateLimiter } = require('../middleware/rateLimiter');
const { validateRepoName } = require('../middleware/validateInput');
const alertService = require('../services/alertService');
const statusPageService = require('../services/statusPageService');
const auditLogService = require('../services/auditLogService');

const router = express.Router();

function isOwnerOrAdmin(repoName, user) {
  if (user.id === 0 || user.role === 'admin' || user.role === 'owner') return true; // admin API key / admin users
  const db = require('../db').getDb();
  return !!db.prepare('SELECT id FROM app_configs WHERE repo_name = ? AND user_id = ?').get(repoName, user.id);
}

function guard(req, res) {
  const { repoName } = req.params;
  if (!validateRepoName(repoName)) { res.status(400).json({ message: 'Invalid repository name' }); return false; }
  if (!isOwnerOrAdmin(repoName, req.user)) { res.status(404).json({ message: 'App not found' }); return false; }
  return true;
}

function fail(res, err) {
  if (err instanceof alertService.AlertError) return res.status(err.code === 'NO_CHANNEL' ? 409 : 400).json({ message: err.message });
  return res.status(500).json({ message: 'Alert operation failed' });
}

router.get('/apps/:repoName/alerts', authMiddleware, apiRateLimiter, (req, res) => {
  if (!guard(req, res)) return;
  try { res.json(alertService.getAlertSettings(req.params.repoName)); } catch (err) { fail(res, err); }
});

router.put('/apps/:repoName/alerts', authMiddleware, apiRateLimiter, (req, res) => {
  if (!guard(req, res)) return;
  try {
    const saved = alertService.saveAlertSettings(req.params.repoName, req.body);
    auditLogService.log(req.user, 'alerts.update', 'app', req.params.repoName, { events: saved.enabled_events, status_page_public: saved.status_page_public });
    res.json(saved);
  } catch (err) { fail(res, err); }
});

router.post('/apps/:repoName/alerts/test', authMiddleware, apiRateLimiter, async (req, res) => {
  if (!guard(req, res)) return;
  try {
    const result = await alertService.sendTestAlert(req.params.repoName);
    const ok = result.sent > 0;
    res.status(ok ? 200 : 502).json({ message: ok ? 'Test alert sent' : 'The webhook did not accept the message', ...result });
  } catch (err) { fail(res, err); }
});

router.get('/status/:repoName', (req, res, next) => {
  // Browsers ask for HTML: let the page route in app.js answer. fetch()/curl (Accept: */*) get the JSON.
  if (req.accepts(['json', 'html']) === 'html') return next('route');
  next();
}, apiRateLimiter, (req, res) => {
  const { repoName } = req.params;
  if (!validateRepoName(repoName)) return res.status(404).json({ message: 'Not found' });
  try {
    const status = statusPageService.getPublicStatus(repoName);
    if (!status) return res.status(404).json({ message: 'Not found' });
    res.json(status);
  } catch {
    res.status(500).json({ message: 'Failed to load status' });
  }
});

module.exports = router;
