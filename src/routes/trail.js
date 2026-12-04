// Activity Trail API (docs/ROADMAP_ROUND2.md, MVP item 3).
//
//   GET /trail?limit&offset&user&app&result&action&ip&from&to    who did what, to which app, from which IP,
//                                                                 allowed or denied; newest first
//   GET /trail/export?format=csv|json&<same filters>              the filtered trail as a file (max 10,000 rows)
//
// Who may call it is decided in services/policy.js (trail.view = owner).

const express = require('express');
const { apiRateLimiter } = require('../middleware/rateLimiter');
const trailService = require('../services/trailService');

const router = express.Router();

router.get('/trail', apiRateLimiter, (req, res) => {
  try {
    res.json(trailService.list(req.query));
  } catch (err) {
    res.status(500).json({ message: 'Failed to read the activity trail' });
  }
});

router.get('/trail/export', apiRateLimiter, (req, res) => {
  try {
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const file = trailService.exportTrail(req.query, format);
    trailService.record({ user: req.user, action: 'trail.export', result: 'success', detail: { format, rows: file.count } });
    res.setHeader('Content-Type', file.type);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(file.body);
  } catch (err) {
    res.status(500).json({ message: 'Failed to export the activity trail' });
  }
});

module.exports = router;
