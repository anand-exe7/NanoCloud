// OWNER: Mirudull | PLAN: docs/PLAN.md — USP 1 (Flight Recorder)
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { redactLine, redactLines } = require('./logRedaction');
const { validateRepoName } = require('../middleware/validateInput');

const DEFAULT_TAIL = 200;
const MAX_TAIL = 2000;

function getContainerName(repoName) {
  const file = path.join(config.REPOS_BASE_PATH, repoName, 'active_container.txt');
  try {
    const name = fs.readFileSync(file, 'utf8').trim();
    if (name && validateRepoName(name) && !name.endsWith('-candidate')) return name;
  } catch {}
  return repoName;
}

function getAppSecretValues(repoName) {
  try {
    const db = require('../db').getDb();
    const { decrypt } = require('./encryption');
    const rows = db.prepare('SELECT value_encrypted FROM app_env_vars WHERE repo_name = ?').all(repoName);
    const values = [];
    for (const r of rows) {
      try { values.push(decrypt(r.value_encrypted)); } catch {}
    }
    return values;
  } catch {
    return [];
  }
}

function clampTail(tail) {
  const n = parseInt(tail, 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_TAIL;
  return Math.min(n, MAX_TAIL);
}

/** Last `tail` lines of the running app's container logs (`docker logs --tail`). Returns string[]. */
function getRecentLogs(repoName, tail = DEFAULT_TAIL) {
  if (!validateRepoName(repoName)) throw new Error('Invalid repository name');
  const n = clampTail(tail);
  const container = getContainerName(repoName);
  const res = cp.spawnSync('docker', ['logs', '--tail', String(n), container], {
    timeout: 5000,
    maxBuffer: 2 * 1024 * 1024,
    encoding: 'utf8',
  });
  if (res.error || res.status !== 0) return [];
  // docker logs writes container stdout to stdout and container stderr to stderr.
  const splitLines = (s) => {
    if (!s) return [];
    const arr = s.replace(/\r\n/g, '\n').split('\n');
    if (arr.length > 0 && arr[arr.length - 1] === '') arr.pop();
    return arr;
  };
  const lines = [...splitLines(res.stdout), ...splitLines(res.stderr)];
  if (lines.length === 0) return [];
  return redactLines(lines.slice(-n), getAppSecretValues(repoName));
}

/**
 * Stream live container logs to an SSE response (`docker logs -f`).
 * Kills the child process when the client disconnects. Returns a stop() function.
 */
function streamLogs(repoName, res) {
  if (!validateRepoName(repoName)) throw new Error('Invalid repository name');
  const container = getContainerName(repoName);
  const secrets = getAppSecretValues(repoName);

  if (!res.headersSent) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
  }
  res.write(`data: ${JSON.stringify({ type: 'connected', repo_name: repoName })}\n\n`);

  const child = cp.spawn('docker', ['logs', '-f', '--tail', '50', container], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stopped = false;
  const emit = (line) => {
    if (stopped || res.writableEnded) return;
    res.write(`data: ${JSON.stringify({ line: redactLine(line, secrets) })}\n\n`);
  };

  function wireStream(stream) {
    if (!stream) return () => {};
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk.toString('utf8').replace(/\r\n/g, '\n');
      const parts = buf.split('\n');
      buf = parts.pop();
      for (const line of parts) emit(line);
    });
    return () => { if (buf) { emit(buf); buf = ''; } };
  }

  const flushOut = wireStream(child.stdout);
  const flushErr = wireStream(child.stderr);

  function stop() {
    if (stopped) return;
    stopped = true;
    try { child.kill('SIGTERM'); } catch {}
    if (!res.writableEnded) res.end();
  }

  child.on('error', (err) => {
    if (!stopped && !res.writableEnded) {
      res.write(`data: ${JSON.stringify({ type: 'error', message: err.message })}\n\n`);
    }
    stop();
  });

  child.on('close', () => {
    if (!stopped) {
      flushOut();
      flushErr();
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'end' })}\n\n`);
      }
      stop();
    }
  });

  res.on('close', stop);
  return stop;
}

module.exports = { getRecentLogs, streamLogs, getContainerName, getAppSecretValues };
