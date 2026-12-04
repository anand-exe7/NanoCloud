// OWNER: Vinoth | docs/ADDONS.md §2 — Quarantine / incident mode
// SKELETON: every route answers 501. Not mounted in src/app.js yet.
//
//   POST /apps/:repoName/quarantine           quarantine the app (owner/admin only)
//   POST /apps/:repoName/quarantine/release   release it
//   GET  /apps/:repoName/quarantine           current status
//   GET  /apps/:repoName/quarantine/evidence  download the evidence bundle

const express = require('express');

const router = express.Router();
const notImplemented = (req, res) => res.status(501).json({ message: 'Not implemented' });

router.post('/apps/:repoName/quarantine', notImplemented);
router.post('/apps/:repoName/quarantine/release', notImplemented);
router.get('/apps/:repoName/quarantine', notImplemented);
router.get('/apps/:repoName/quarantine/evidence', notImplemented);

module.exports = router;
