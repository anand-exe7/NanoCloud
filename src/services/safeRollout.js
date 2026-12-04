// OWNER: Vinoth | PLAN: docs/PLAN.md — USP 3 (Safe Rollout)
//
// The "verify the new version before it replaces the live one" logic lives in scripts/deploy.sh
// (SAFE_ROLLOUT=1). This module is the API side: which versions can be rolled back to, and the
// signed one-click rollback links that alert messages embed.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const config = require('../config');
const deploymentService = require('./deploymentService');
const { validateRepoName, validateDeploymentId } = require('../middleware/validateInput');

const DEFAULT_TOKEN_TTL_SECONDS = 24 * 60 * 60;

/** Image tag scripts/build.sh gives a deployment: <repo lowercased>:<deployment id>. */
function imageTagFor(repoName, deploymentId) {
  return `${String(repoName).toLowerCase()}:${deploymentId}`;
}

function readTrimmed(file) {
  try { return fs.readFileSync(file, 'utf8').trim() || null; } catch { return null; }
}

/** Set of "repo:tag" images present in the local Docker, or null if Docker cannot be queried. */
function listLocalImages(repoName) {
  try {
    // spawnSync is read from the module at call time (not destructured at load) so tests can fake docker
    const r = require('child_process').spawnSync('docker', ['images', '--format', '{{.Repository}}:{{.Tag}}', String(repoName).toLowerCase()], {
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (!r || r.error || r.status !== 0) return null;
    return new Set(String(r.stdout).split('\n').map((l) => l.trim()).filter(Boolean));
  } catch {
    return null;
  }
}

/**
 * Versions of an app that can be rolled back to (successful deployments, newest first).
 * Returns [{ deployment_id, branch, commit_hash, deployed_at, image, image_available, active, previous }].
 * image_available is null when Docker could not be queried.
 */
function listVersions(repoName) {
  const repoDir = path.join(config.REPOS_BASE_PATH, repoName);
  const activeImage = readTrimmed(path.join(repoDir, 'active_image.txt'));
  const previousImage = readTrimmed(path.join(repoDir, 'previous_image.txt'));
  const images = listLocalImages(repoName);

  return deploymentService
    .listByApp(repoName)
    .filter((d) => d.state === 'SUCCESS' && d.branch !== 'rollback')
    .map((d) => {
      const image = imageTagFor(repoName, d.deployment_id);
      return {
        deployment_id: d.deployment_id,
        branch: d.branch || null,
        commit_hash: d.commit_hash || null,
        deployed_at: d.updated_at || d.created_at || null,
        image,
        image_available: images === null ? null : images.has(image),
        active: image === activeImage,
        previous: image === previousImage,
      };
    });
}

// ---- signed rollback links --------------------------------------------------------------------

function signingKey() {
  return `sentinel-rollback-link:v1:${config.SENTINEL_API_KEY}`;
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function sign(payloadB64) {
  return crypto.createHmac('sha256', signingKey()).update(payloadB64).digest();
}

/**
 * Create a signed, expiring token that authorizes rolling `repoName` back to `deploymentId`.
 * Returns { token, expires_at }. Embed it in alert links: /rollback/<token> (UI page) which calls
 * POST /rollback-links/<token>.
 */
function createRollbackToken(repoName, deploymentId, ttlSeconds = DEFAULT_TOKEN_TTL_SECONDS) {
  if (!validateRepoName(repoName)) throw new Error('Invalid repository name');
  if (!validateDeploymentId(deploymentId)) throw new Error('Invalid deployment ID');
  const exp = Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(ttlSeconds));
  const payload = b64url(JSON.stringify({ v: 1, r: repoName, d: deploymentId, e: exp }));
  return { token: `${payload}.${b64url(sign(payload))}`, expires_at: new Date(exp * 1000).toISOString() };
}

/** Returns { repo_name, deployment_id, expires_at } for a valid, unexpired token; otherwise null. */
function verifyRollbackToken(token) {
  try {
    if (typeof token !== 'string' || token.length > 1024) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;

    const expected = sign(payload);
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;

    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || data.v !== 1 || typeof data.e !== 'number' || data.e <= Math.floor(Date.now() / 1000)) return null;
    if (!validateRepoName(data.r) || !validateDeploymentId(data.d)) return null;
    return { repo_name: data.r, deployment_id: data.d, expires_at: new Date(data.e * 1000).toISOString() };
  } catch {
    return null;
  }
}

// ---- stretch: nginx upstream switch (NOT implemented) ------------------------------------------
// Today Safe Rollout verifies the candidate on a spare port and then replaces the live container
// (a few seconds of restart). A true zero-downtime switch would re-point the nginx upstream; that
// touches nginx-config.sh / certbot and is intentionally left for later.
function notImplemented(name) {
  throw new Error(`safeRollout.${name}: not implemented (stretch: nginx upstream switch)`);
}
function startCandidate() { return notImplemented('startCandidate'); }
function promoteCandidate() { return notImplemented('promoteCandidate'); }
function switchBack() { return notImplemented('switchBack'); }

module.exports = {
  imageTagFor,
  listVersions,
  createRollbackToken,
  verifyRollbackToken,
  startCandidate,
  promoteCandidate,
  switchBack,
};
