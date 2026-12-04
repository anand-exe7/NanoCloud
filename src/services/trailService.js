// Activity Trail (docs/ROADMAP_ROUND2.md, MVP item 3) — "CloudTrail" for Sentinel.
//
// Answers: who did what, to which app, from which IP, and was it allowed?
//
//   record({ user, action, app, result, ip, detail })   one place that writes a trail entry
//   middleware                                          per request: remembers the caller's IP for every
//                                                       audit row, and records every change (POST/PUT/PATCH/
//                                                       DELETE) and every refused request
//   list({ limit, offset })                             the trail, newest first, for GET /trail
//
// The trail is stored in the audit_log table, so the tamper-evident hash chain (AUDIT_CHAIN=1) covers it.
// Never throws into a request: a trail problem must not break the call being recorded.

const { AsyncLocalStorage } = require('async_hooks');
const { getDb } = require('../db');

const store = new AsyncLocalStorage();
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// Called on every page load by the session keep-alive: recording it would bury the real activity.
const SKIP = new Set(['POST /auth/refresh']);
const RESULTS = ['success', 'denied', 'failed'];

/** "::ffff:10.0.0.1" -> "10.0.0.1". Uses req.ip, which honours app.set('trust proxy', 1) behind nginx. */
function clientIp(req) {
  const raw = (req && (req.ip || (req.socket && req.socket.remoteAddress))) || null;
  if (!raw) return null;
  return String(raw).replace(/^::ffff:/, '').slice(0, 64);
}

function resultFor(status) {
  if (status < 400) return 'success';
  if (status === 401 || status === 403) return 'denied';
  return 'failed';
}

/** The IP of the request being handled right now, or null outside a request. */
function currentIp() {
  const ctx = store.getStore();
  return ctx ? ctx.ip : null;
}

/** Lets the middleware know the route already wrote its own audit row, so the request is not logged twice. */
function markAudited() {
  const ctx = store.getStore();
  if (ctx) ctx.audited = true;
}

// resource: optional { type, id } to store instead of the app (enforcePolicy stores the refused route).
function record({ user, action, app, result, ip, detail, resource } = {}) {
  try {
    const auditLogService = require('./auditLogService');
    const details = { result: RESULTS.includes(result) ? result : 'success', ...(detail || {}) };
    if (app) details.app = String(app);
    const type = resource ? resource.type : (app ? 'app' : null);
    const id = resource ? resource.id : (app || null);
    auditLogService.log(user || null, String(action || 'unknown').slice(0, 200), type, id, details,
      { ip: ip === undefined ? currentIp() : ip });
    const ctx = store.getStore();
    if (ctx) ctx.recorded = true;
  } catch (err) {
    console.error(`activity trail: ${err.message}`);
  }
}

/** Who to name for a request nobody signed in to: the login form's username, never the password. */
function claimedUser(req) {
  const name = req.body && typeof req.body.username === 'string' ? req.body.username.trim().slice(0, 64) : '';
  return name ? { id: null, username: name } : null;
}

function middleware(req, res, next) {
  const ctx = { ip: clientIp(req), audited: false, recorded: false };
  if (MUTATING.has(req.method)) {
    res.on('finish', () => {
      try {
        const policy = require('./policy');
        const hit = policy.match(req.method, req.path);
        // The URL pattern, never the raw path: raw paths can carry tokens (invite, rollback links).
        const route = `${req.method} ${hit ? hit.pattern : '(unknown route)'}`;
        if (SKIP.has(route)) return;
        const result = resultFor(res.statusCode);
        if (ctx.recorded) return;                         // enforcePolicy already recorded the denial
        if (ctx.audited && result === 'success') return;  // the route wrote a clearer audit row itself
        store.run(ctx, () => record({
          user: req.user || claimedUser(req),
          action: route,
          app: hit && hit.params ? hit.params.repoName : null,
          result,
          ip: ctx.ip,
          detail: {
            status: res.statusCode,
            user_agent: String(req.headers['user-agent'] || '').slice(0, 200) || undefined,
          },
        }));
      } catch (err) {
        console.error(`activity trail: ${err.message}`);
      }
    });
  }
  store.run(ctx, next);
}

function parseDetails(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return { raw: text }; }
}

/** The trail for the admin page: newest first. */
function list({ limit, offset } = {}) {
  const db = getDb();
  const lim = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
  const off = Math.max(parseInt(offset, 10) || 0, 0);
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?').all(lim, off);
  const total = db.prepare('SELECT COUNT(*) AS c FROM audit_log').get().c;
  const entries = rows.map((r) => {
    const details = parseDetails(r.details);
    const result = details && RESULTS.includes(details.result)
      ? details.result
      : (r.action === 'access.denied' ? 'denied' : 'success');
    return {
      id: r.id,
      time: r.created_at,
      user: r.username || 'system',
      action: r.action,
      app: r.resource_type === 'app' ? r.resource_id : (details && details.app) || null,
      result,
      ip: r.ip_address || null,
      details,
    };
  });
  return { entries, total, limit: lim, offset: off };
}

module.exports = { record, middleware, list, currentIp, markAudited, clientIp };
