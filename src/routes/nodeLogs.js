// Node logs API (docs/ROADMAP_ROUND2.md, step 8). Owner only (node.view, see services/policy.js).
//
//   GET  /nodelogs?source&level&app&q&limit&before_id   newest first
//   GET  /nodelogs?after_id=<id>&...                     live tail: only newer lines, oldest first
//   GET  /nodelogs/summary                               counts per source and level (24h), apps, last collection
//   GET  /nodelogs/download?<same filters>               plain text file
//   POST /nodelogs/collect                               collect now (instead of waiting for the next run)

const express = require('express');
const { apiRateLimiter } = require('../middleware/rateLimiter');
const nodeLogService = require('../services/nodeLogService');

const router = express.Router();

router.get('/nodelogs', apiRateLimiter, (req, res) => {
  try { res.json(nodeLogService.list(req.query)); } catch (err) { res.status(500).json({ message: 'Failed to read node logs' }); }
});

router.get('/nodelogs/summary', apiRateLimiter, (req, res) => {
  try { res.json(nodeLogService.summary()); } catch (err) { res.status(500).json({ message: 'Failed to read node logs' }); }
});

router.get('/nodelogs/download', apiRateLimiter, (req, res) => {
  try {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sentinel-node-logs-${new Date().toISOString().slice(0, 10)}.log"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(nodeLogService.download(req.query));
  } catch (err) { res.status(500).json({ message: 'Failed to export node logs' }); }
});

router.post('/nodelogs/collect', apiRateLimiter, async (req, res) => {
  try { res.json(await nodeLogService.collect()); } catch (err) { res.status(500).json({ message: 'Collection failed' }); }
});

module.exports = router;
