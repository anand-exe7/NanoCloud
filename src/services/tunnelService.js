// Free public URL through a Cloudflare quick tunnel (docs/ROADMAP_ROUND2.md, step 5).
//
// One switch per app. On: Sentinel starts `cloudflared tunnel --url http://127.0.0.1:<port>` and shows the public
// https://<random>.trycloudflare.com address it prints. No domain, no open ports, no cost.
//
//   start(repo, { hours, user })   start (or restart) the tunnel; resolves once the URL is known or it failed
//   stop(repo, { user, reason })   stop it
//   status(repo)                   what the Public URL tab shows
//   startAll()                     on Sentinel start: bring back the tunnels that were on (they get a NEW url)
//
// Where traffic goes: the app's nginx site (so canary and blue-green weights apply) when the app has a domain,
// otherwise straight to the app's published port on this server.
//
// Honest limits (also shown in the UI): quick tunnels are for demos and testing. The URL changes every time the
// tunnel starts, there is no uptime promise, and a stable URL needs a free Cloudflare account and a domain (a named
// tunnel). cloudflared must be installed; when it is not, the tab says how to install it.
//
// State: repos/<app>/tunnel.json. Tunnels switch themselves off after `hours` (default 24, at most 168).

const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const config = require('../config');
const appConfigService = require('./appConfigService');
const auditLogService = require('./auditLogService');
const logger = require('./loggerService');
const { validateRepoName } = require('../middleware/validateInput');

class TunnelError extends Error {
  constructor(code, message) { super(message); this.name = 'TunnelError'; this.code = code; } // INVALID | UNAVAILABLE | NO_TARGET | QUARANTINED | FAILED
}

// Exclude Cloudflare's own API endpoint (api.trycloudflare.com) which appears in retry/error logs.
const URL_RE = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i;
const DEFAULT_HOURS = 24;
const MAX_HOURS = 168;
const START_TIMEOUT_MS = Number(process.env.TUNNEL_START_TIMEOUT_MS) || 30000;
const MAX_RESTARTS = 3;
const NOTE = 'Quick tunnels are for demos and testing: the address changes every time the tunnel starts and there is no uptime promise. For a stable address, use a free Cloudflare account and your own domain (a named tunnel).';

const procs = new Map(); // repo -> { child, timer, restarts, stopping }

function bin() { return process.env.CLOUDFLARED_BIN || 'cloudflared'; }
function checkRepo(repo) { if (!validateRepoName(repo)) throw new TunnelError('INVALID', 'Invalid repository name'); }
const stateFile = (repo) => path.join(config.REPOS_BASE_PATH, repo, 'tunnel.json');
function readState(repo) { try { return JSON.parse(fs.readFileSync(stateFile(repo), 'utf8')); } catch { return null; } }
function saveState(repo, s) {
  fs.mkdirSync(path.dirname(stateFile(repo)), { recursive: true });
  fs.writeFileSync(stateFile(repo), JSON.stringify(s, null, 2));
}
function audit(user, action, repo, details) { try { auditLogService.log(user || null, action, 'app', repo, details); } catch { /* never block */ } }

let availability = null; // { at, available, version }
/** Is cloudflared installed? Cached for a minute. */
function checkAvailable(force = false) {
  if (!force && availability && Date.now() - availability.at < 60000) return Promise.resolve(availability);
  return new Promise((resolve) => {
    execFile(bin(), ['--version'], { timeout: 5000 }, (err, stdout, stderr) => {
      const out = `${stdout || ''}${stderr || ''}`.trim();
      const m = /version\s+([0-9][^\s]*)/i.exec(out);
      availability = { at: Date.now(), available: !err, version: !err ? (m ? m[1] : out.split('\n')[0].slice(0, 60)) : null };
      resolve(availability);
    });
  });
}

/** Where the tunnel should send traffic. */
function targetFor(repo) {
  const cfg = appConfigService.getAppConfig(repo);
  if (!cfg) throw new TunnelError('NO_TARGET', 'App not found');
  if (cfg.domain && /^[a-z0-9.-]{1,253}$/i.test(cfg.domain)) {
    return { url: `http://127.0.0.1:${Number(process.env.NGINX_HTTP_PORT) || 80}`, host: cfg.domain, via: 'nginx' };
  }
  const port = Number(cfg.host_port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TunnelError('NO_TARGET', 'This app has no port on this server yet: deploy it once first');
  }
  return { url: `http://${process.env.HEALTH_HOST || '127.0.0.1'}:${port}`, host: null, via: 'port' };
}

function isQuarantined(repo) { return fs.existsSync(path.join(config.REPOS_BASE_PATH, repo, 'quarantined.txt')); }

function kill(repo) {
  const p = procs.get(repo);
  if (!p) return;
  p.stopping = true;
  clearTimeout(p.timer);
  try { p.child.kill('SIGTERM'); } catch { /* already gone */ }
  procs.delete(repo);
}

/** Spawn cloudflared and wait for its public URL. */
function launch(repo, state) {
  return new Promise((resolve) => {
    const args = ['tunnel', '--no-autoupdate', '--url', state.target.url];
    if (state.target.host) args.push('--http-host-header', state.target.host);
    let child;
    try {
      child = spawn(bin(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ ok: false, error: err.message }); return;
    }
    const entry = { child, timer: null, restarts: (procs.get(repo) || {}).restarts || 0, stopping: false };
    procs.set(repo, entry);
    let done = false;
    let tail = '';
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const onData = (buf) => {
      const text = buf.toString();
      tail = (tail + text).slice(-2000);
      const m = URL_RE.exec(text) || URL_RE.exec(tail);
      if (m) finish({ ok: true, url: m[0], pid: child.pid });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => finish({ ok: false, error: err.code === 'ENOENT' ? 'cloudflared is not installed' : err.message }));
    child.on('exit', (code) => {
      finish({ ok: false, error: `cloudflared exited (${code}) before giving an address${tail ? `: ${tail.trim().split('\n').pop().slice(0, 200)}` : ''}` });
      onExit(repo, entry, code);
    });
    setTimeout(() => finish({ ok: false, error: 'cloudflared did not give an address within 30 seconds' }), START_TIMEOUT_MS).unref();
  });
}

/** cloudflared stopped. If nobody asked for that, try again a few times (the address will change). */
function onExit(repo, entry, code) {
  if (entry.stopping || procs.get(repo) !== entry) return;
  procs.delete(repo);
  const state = readState(repo);
  // Only a tunnel that was up gets restarted; a failed start is reported by start() itself.
  if (!state || !state.enabled || state.status !== 'running') return;
  if (entry.restarts >= MAX_RESTARTS) {
    saveState(repo, { ...state, status: 'error', url: null, pid: null, error: `cloudflared stopped (exit ${code}) and did not stay up after ${MAX_RESTARTS} restarts` });
    logger.log(repo, 'ERROR', '-', 'Public tunnel stopped and could not be restarted');
    return;
  }
  const delay = 2000 * (entry.restarts + 1);
  saveState(repo, { ...state, status: 'restarting', url: null, pid: null });
  setTimeout(async () => {
    const s = readState(repo);
    if (!s || !s.enabled) return;
    procs.set(repo, { child: null, timer: null, restarts: entry.restarts + 1, stopping: false });
    await bringUp(repo, s, null).catch(() => {});
  }, delay).unref();
}

async function bringUp(repo, state, user) {
  const r = await launch(repo, state);
  const now = new Date();
  if (!r.ok) {
    kill(repo);
    const failed = { ...state, status: 'error', url: null, pid: null, error: r.error };
    saveState(repo, failed);
    return failed;
  }
  const up = { ...state, status: 'running', url: r.url, pid: r.pid, error: null, url_since: now.toISOString() };
  saveState(repo, up);
  const p = procs.get(repo);
  if (p) {
    const ms = Math.max(0, new Date(state.expires_at).getTime() - Date.now());
    p.timer = setTimeout(() => { stop(repo, { reason: 'Switched off automatically (time limit reached)' }).catch(() => {}); }, ms);
    p.timer.unref();
  }
  audit(user, 'tunnel.url', repo, { url: r.url });
  logger.log(repo, 'INFO', '-', `Public tunnel up: ${r.url}`);
  return up;
}

async function start(repo, { hours, user } = {}) {
  checkRepo(repo);
  const h = hours === undefined ? DEFAULT_HOURS : Number(hours);
  if (!Number.isInteger(h) || h < 1 || h > MAX_HOURS) throw new TunnelError('INVALID', `hours must be a whole number from 1 to ${MAX_HOURS}`);
  if (isQuarantined(repo)) throw new TunnelError('QUARANTINED', 'This app is quarantined: release it before making it public');
  const avail = await checkAvailable(true);
  if (!avail.available) throw new TunnelError('UNAVAILABLE', 'cloudflared is not installed on this server');
  const target = targetFor(repo);
  kill(repo);
  const now = new Date();
  const state = {
    enabled: true, status: 'starting', url: null, pid: null, error: null, target,
    started_at: now.toISOString(), expires_at: new Date(now.getTime() + h * 3600000).toISOString(), hours: h,
    started_by: user && user.username ? user.username : null,
  };
  saveState(repo, state);
  procs.set(repo, { child: null, timer: null, restarts: 0, stopping: false });
  audit(user, 'tunnel.start', repo, { hours: h, via: target.via });
  const result = await bringUp(repo, state, user);
  if (result.status !== 'running') throw new TunnelError('FAILED', result.error || 'The tunnel did not start');
  return status(repo);
}

async function stop(repo, { user, reason } = {}) {
  checkRepo(repo);
  const existing = readState(repo);
  if (!procs.has(repo) && (!existing || !existing.enabled)) return status(repo); // nothing to stop
  kill(repo);
  const state = existing || {};
  saveState(repo, { ...state, enabled: false, status: 'stopped', url: null, pid: null, stopped_at: new Date().toISOString(), stop_reason: reason || null });
  audit(user, 'tunnel.stop', repo, { reason: reason || 'switched off' });
  logger.log(repo, 'INFO', '-', `Public tunnel stopped${reason ? `: ${reason}` : ''}`);
  return status(repo);
}

async function status(repo) {
  checkRepo(repo);
  const avail = await checkAvailable();
  const s = readState(repo) || { enabled: false, status: 'stopped' };
  // A tunnel marked running whose process is gone (Sentinel restarted, or the process was killed) is not running.
  const alive = procs.has(repo) && procs.get(repo).child;
  const st = s.status === 'running' && !alive ? 'stopped' : s.status;
  return {
    available: avail.available, version: avail.version,
    enabled: !!s.enabled && st !== 'stopped', status: st, url: st === 'running' ? s.url : null,
    started_at: s.started_at || null, expires_at: s.expires_at || null, hours: s.hours || DEFAULT_HOURS,
    via: s.target ? s.target.via : null, error: s.error || null, stop_reason: s.stop_reason || null,
    note: NOTE,
    install_help: avail.available ? null : 'Install cloudflared on the server: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ (for example `sudo apt install cloudflared` after adding Cloudflare\'s package repository). Then try again.',
  };
}

/** Public URL of a running tunnel, or null (for the dashboard). */
function publicUrl(repo) {
  const s = readState(repo);
  return s && s.status === 'running' && procs.has(repo) ? s.url : null;
}

/** On Sentinel start: tunnels that were on come back (with a new address), unless their time is up. */
async function startAll() {
  let repos = [];
  try { repos = fs.readdirSync(config.REPOS_BASE_PATH); } catch { return; }
  for (const repo of repos) {
    if (!validateRepoName(repo)) continue;
    const s = readState(repo);
    if (!s || !s.enabled) continue;
    const hoursLeft = (new Date(s.expires_at).getTime() - Date.now()) / 3600000;
    if (!(hoursLeft > 0)) { await stop(repo, { reason: 'Time limit reached while Sentinel was off' }).catch(() => {}); continue; }
    try { await start(repo, { hours: Math.max(1, Math.ceil(hoursLeft)), user: null }); } catch (err) {
      logger.log(repo, 'WARN', '-', `Public tunnel could not be restarted: ${err.message}`);
    }
  }
}

function stopAllForShutdown() { for (const repo of [...procs.keys()]) kill(repo); }

module.exports = { TunnelError, start, stop, status, publicUrl, startAll, stopAllForShutdown, checkAvailable, NOTE, URL_RE };
