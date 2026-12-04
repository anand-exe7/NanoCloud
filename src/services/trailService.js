// Activity Trail (docs/ROADMAP_ROUND2.md, MVP item 3) — "CloudTrail" for Sentinel.
//
// Answers: who did what, to which app, from which IP, and was it allowed?
//
//   record({ user, action, app, result, ip, detail })   one place that writes a trail entry
//   middleware                                          per request: remembers the caller's IP for every
//                                                       audit row, and records every change (POST/PUT/PATCH/
//                                                       DELETE) and every refused request
//   list(filters)                                       the trail, newest first, filtered, for GET /trail
//   exportTrail(filters, format)                        the same as CSV or JSON, for GET /trail/export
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

// result of a row, in SQL: details.result, else "denied" for access.denied, else "success"
const RESULT_SQL = "COALESCE(CASE WHEN json_valid(details) THEN json_extract(details, '$.result') END, CASE WHEN action = 'access.denied' THEN 'denied' ELSE 'success' END)";
const APP_SQL = "COALESCE(CASE WHEN resource_type = 'app' THEN resource_id END, CASE WHEN json_valid(details) THEN json_extract(details, '$.app') END)";

/** WHERE clause for the filters: user, app, result, action (contains), ip, from / to (dates or ISO times). */
function whereFor(f = {}) {
  const where = [];
  const params = [];
  const str = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const user = str(f.user, 64);
  if (user) { where.push('username = ?'); params.push(user); }
  const app = str(f.app, 100);
  if (app) { where.push(`${APP_SQL} = ?`); params.push(app); }
  const result = str(f.result, 10);
  if (result && RESULTS.includes(result)) { where.push(`${RESULT_SQL} = ?`); params.push(result); }
  const action = str(f.action, 100);
  if (action) { where.push("action LIKE ? ESCAPE '\\'"); params.push(`%${action.replace(/[\\%_]/g, (c) => `\\${c}`)}%`); }
  const ip = str(f.ip, 64);
  if (ip) { where.push('ip_address = ?'); params.push(ip); }
  // Times are stored as "YYYY-MM-DD HH:MM:SS" (UTC). A bare date "to" includes that whole day.
  const time = (v) => { const t = str(v, 30); return t && /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?/.test(t) ? t.replace('T', ' ').slice(0, 19) : null; };
  const from = time(f.from);
  if (from) { where.push('created_at >= ?'); params.push(from); }
  const to = time(f.to);
  if (to) { where.push('created_at <= ?'); params.push(to.length === 10 ? `${to} 23:59:59` : to); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

function toEntry(r) {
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
    user_agent: (details && details.user_agent) || null,
    details,
  };
}

/** The trail for the admin page: newest first, filtered. Also the choices for the filter menus. */
function list(filters = {}) {
  const db = getDb();
  const lim = Math.min(Math.max(parseInt(filters.limit, 10) || 100, 1), 500);
  const off = Math.max(parseInt(filters.offset, 10) || 0, 0);
  const w = whereFor(filters);
  const rows = db.prepare(`SELECT * FROM audit_log ${w.sql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...w.params, lim, off);
  const total = db.prepare(`SELECT COUNT(*) AS c FROM audit_log ${w.sql}`).get(...w.params).c;
  const users = db.prepare("SELECT DISTINCT username AS u FROM audit_log WHERE username IS NOT NULL ORDER BY u LIMIT 200").all().map((x) => x.u);
  const apps = db.prepare(`SELECT DISTINCT ${APP_SQL} AS a FROM audit_log WHERE ${APP_SQL} IS NOT NULL ORDER BY a LIMIT 200`).all().map((x) => x.a);
  return { entries: rows.map(toEntry), total, limit: lim, offset: off, choices: { users, apps, results: RESULTS } };
}

const EXPORT_MAX = 10000;
function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  // Quote everything; neutralise spreadsheet formulas (=, +, -, @ at the start).
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The filtered trail for download: { filename, type, body }. Newest first, at most 10,000 rows. */
function exportTrail(filters = {}, format = 'csv') {
  const db = getDb();
  const w = whereFor(filters);
  const rows = db.prepare(`SELECT * FROM audit_log ${w.sql} ORDER BY id DESC LIMIT ?`).all(...w.params, EXPORT_MAX).map(toEntry);
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'json') {
    return { filename: `sentinel-trail-${stamp}.json`, type: 'application/json', body: JSON.stringify(rows, null, 2), count: rows.length };
  }
  const head = ['time_utc', 'user', 'action', 'app', 'result', 'ip', 'user_agent', 'details'];
  const lines = [head.join(',')].concat(rows.map((e) => [e.time, e.user, e.action, e.app, e.result, e.ip, e.user_agent,
    e.details ? JSON.stringify(e.details) : ''].map(csvCell).join(',')));
  return { filename: `sentinel-trail-${stamp}.csv`, type: 'text/csv; charset=utf-8', body: `${lines.join('\r\n')}\r\n`, count: rows.length };
}

module.exports = { record, middleware, list, exportTrail, currentIp, markAudited, clientIp, EXPORT_MAX };
