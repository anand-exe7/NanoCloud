// Applies services/policy.js to every request, before any route runs.
//
//   no sign-in                   -> 401
//   app not reachable by you     -> 404 (the app does not exist for you)
//   role lacks the permission    -> 403, and the attempt is written to the audit log ("access.denied")
//   no policy entry for the URL  -> 403 (deny by default), unless it is a static page or asset
//
// The pages and assets of the dashboard are plain files: the data they show comes from the API, which is protected.

const policy = require('../services/policy');
const accessService = require('../services/accessService');
const identityService = require('../services/identityService');
const auditLogService = require('../services/auditLogService');
const { validateRepoName } = require('./validateInput');

const PAGE_PREFIXES = ['/_next', '/styles', '/dashboard', '/admin', '/login', '/rollback', '/invite', '/tailwind.css', '/favicon'];

function isPageRequest(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (req.path === '/') return true;
  return PAGE_PREFIXES.some((p) => req.path === p || req.path.startsWith(`${p}/`) || req.path.startsWith(p + '.'));
}

// Denied attempts go to the activity trail (services/trailService.js), which writes them to the audit log
// with the caller's IP. If the trail cannot be loaded, fall back to a plain audit row.
function deny(req, res, status, message, detail) {
  if (status === 403 || status === 404) {
    const route = `${req.method} ${req.path}`.slice(0, 200);
    try {
      const trail = require('../services/trailService');
      trail.record({
        user: req.user,
        action: 'access.denied',
        app: detail && detail.app,
        result: 'denied',
        ip: trail.clientIp(req),
        resource: { type: 'route', id: route },
        detail: { route, permission: detail && detail.permission, role: detail && detail.role, status },
      });
    } catch {
      try { auditLogService.log(req.user, 'access.denied', 'route', route, { ...detail, status }); } catch { /* never break the response */ }
    }
  }
  return res.status(status).json({ message });
}

function enforcePolicy(req, res, next) {
  const hit = policy.match(req.method, req.path);

  if (!hit) {
    if (isPageRequest(req)) return next();
    if (req.method === 'OPTIONS') return next();
    return res.status(403).json({ message: 'No access policy for this route' });
  }

  const { spec, params } = hit;
  if (spec === 'public') return next();

  const auth = identityService.authenticate(req, { allowQueryToken: !!spec.sse });
  if (auth.error) return res.status(401).json({ message: auth.error });
  req.user = auth.user;
  if (spec === 'auth') return next();

  // Which app does this request touch?
  let repo = null;
  if (spec.app) {
    try {
      repo = typeof spec.app === 'function' ? spec.app(req, params) : params[spec.app];
    } catch (err) {
      return res.status(500).json({ message: 'Could not check access' }); // never guess: refuse
    }
    // The URL names no existing resource: the route answers 400/404 itself, and there is nothing to protect.
    if (repo === policy.NOT_FOUND) return next();
    if (repo === null || repo === undefined) return res.status(404).json({ message: 'Not found' });
    if (!validateRepoName(repo)) return res.status(400).json({ message: 'Invalid repository name' });
  }

  const decision = accessService.check(req.user, spec.perm, repo);
  if (!decision.allowed) {
    return deny(req, res, decision.status, decision.reason, { permission: spec.perm, app: repo, role: req.user.role });
  }
  return next();
}

module.exports = enforcePolicy;
module.exports.isPageRequest = isPageRequest;
