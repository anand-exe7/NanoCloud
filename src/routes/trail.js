// Activity Trail API (docs/ROADMAP_ROUND2.md, MVP item 3).
//
//   GET /trail?limit=100&offset=0   who did what, to which app, from which IP, allowed or denied; newest first
//
// Who may call it is decided in services/policy.js (trail.view = owner).

const express = require('express');
const { apiRateLimiter } = require('../middleware/rateLimiter');
const trailService = require('../services/trailService');

const router = express.Router();

router.get('/trail', apiRateLimiter, (req, res) => {
  try {
    res.json(trailService.list({ limit: req.query.limit, offset: req.query.offset }));
  } catch (err) {
    res.status(500).json({ message: 'Failed to read the activity trail' });
  }
});

module.exports = router;
