const express = require('express');
const config = require('../config');
const authMiddleware = require('../middleware/authMiddleware');
const { isValidState } = require('../models/deployment');
const deploymentService = require('../services/deploymentService');
const deploymentLogService = require('../services/deploymentLogService');
const logger = require('../services/loggerService');
const { redactLines } = require('../services/logRedaction');
const { apiRateLimiter } = require('../middleware/rateLimiter');
const { validateDeploymentId } = require('../middleware/validateInput');

const router = express.Router();

router.get('/deployments/:deploymentId', authMiddleware, apiRateLimiter, (req, res) => {
  const { deploymentId } = req.params;
  if (!validateDeploymentId(deploymentId)) {
    return res.status(400).json({ message: 'Invalid deployment ID' });
  }
  const deployment = deploymentService.read(deploymentId);
  if (!deployment) {
    return res.status(404).json({ message: 'Deployment not found' });
  }
  res.json(deployment);
});

router.get('/deployments', authMiddleware, apiRateLimiter, (req, res) => {
  // Only deployments of apps this user may reach (everything for an owner).
  const accessService = require('../services/accessService');
  const reachable = new Set(accessService.listAccessibleApps(req.user));
  const deployments = deploymentService.listAll().filter((d) => reachable.has(d.repo_name));
  res.json(deployments);
});

router.patch('/deployments/:deploymentId/state', authMiddleware, apiRateLimiter, (req, res) => {
  const { deploymentId } = req.params;
  const { state, failure_reason, commit_hash } = req.body;

  if (!validateDeploymentId(deploymentId)) {
    return res.status(400).json({ message: 'Invalid deployment ID' });
  }

  if (!state || !isValidState(state)) {
    return res.status(400).json({
      message: 'Invalid state',
    });
  }

  const validHash = typeof commit_hash === 'string' && /^[a-f0-9]{4,40}$/i.test(commit_hash) ? commit_hash : null;

  const apiKey = req.headers['x-api-key'];
  if (!apiKey || apiKey !== config.SENTINEL_API_KEY) {
    return res.status(403).json({ message: 'Only pipeline API key can update deployment state' });
  }

  const deployment = deploymentService.updateState(deploymentId, state, failure_reason || null, validHash);
  if (!deployment) {
    return res.status(404).json({ message: 'Deployment not found' });
  }

  res.json(deployment);
});

router.get('/deployments/:deploymentId/logs', authMiddleware, apiRateLimiter, (req, res) => {
  const { deploymentId } = req.params;
  if (!validateDeploymentId(deploymentId)) {
    return res.status(400).json({ message: 'Invalid deployment ID' });
  }
  try {
    const logs = deploymentLogService.readLogs(deploymentId);
    res.json({ deployment_id: deploymentId, logs: redactLines(logs) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to read logs' });
  }
});

module.exports = router;
