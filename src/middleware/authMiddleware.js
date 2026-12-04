const identityService = require('../services/identityService');

// Route-level sign-in check. The user is loaded fresh from the database (see identityService),
// so the role is always the current one. What the user may DO is decided by enforcePolicy.
function authMiddleware(req, res, next) {
  const result = identityService.authenticate(req);
  if (result.error) return res.status(401).json({ message: result.error });
  req.user = result.user;
  return next();
}

module.exports = authMiddleware;
