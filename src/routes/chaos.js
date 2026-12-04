// OWNER: Vinoth | docs/ADDONS.md §6 — Chaos Drill
// SKELETON: every route answers 501. Not mounted in src/app.js yet.
//
//   POST /apps/:repoName/chaos           start a drill (owner/admin only, rate limited)
//   GET  /apps/:repoName/chaos/:drillId  live timeline of a drill

const express = require('express');

const router = express.Router();
const notImplemented = (req, res) => res.status(501).json({ message: 'Not implemented' });

router.post('/apps/:repoName/chaos', notImplemented);
router.get('/apps/:repoName/chaos/:drillId', notImplemented);

module.exports = router;
