
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const config = require('../config');
const deploymentService = require('./deploymentService');
const { validateRepoName, validateDeploymentId } = require('../middleware/validateInput');

const DEFAULT_TOKEN_TTL_SECONDS = 24 * 60 * 60;

function imageTagFor(repoName, deploymentId) {
  return `${String(repoName).toLowerCase()}:${deploymentId}`;
}

function readTrimmed(file) {
  try { return fs.readFileSync(file, 'utf8').trim() || null; } catch { return null; }
}

function listLocalImages(repoName) {
  try {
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


function signingKey() {
  return `sentinel-rollback-link:v1:${config.SENTINEL_API_KEY}`;
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function sign(payloadB64) {
  return crypto.createHmac('sha256', signingKey()).update(payloadB64).digest();
}

function createRollbackToken(repoName, deploymentId, ttlSeconds = DEFAULT_TOKEN_TTL_SECONDS) {
  if (!validateRepoName(repoName)) throw new Error('Invalid repository name');
  if (!validateDeploymentId(deploymentId)) throw new Error('Invalid deployment ID');
  const exp = Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(ttlSeconds));
  const payload = b64url(JSON.stringify({ v: 1, r: repoName, d: deploymentId, e: exp }));
  return { token: `${payload}.${b64url(sign(payload))}`, expires_at: new Date(exp * 1000).toISOString() };
}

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
