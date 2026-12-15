
const { getDb } = require('../db');

const ROLES = ['owner', 'developer', 'viewer'];

const ALL_PERMISSIONS = [
  'app.view',
  'app.create',
  'app.deploy',
  'app.deploy.production',
  'app.env.read',
  'app.env.write',
  'app.manage',
  'app.admin',
  'members.manage',
  'trail.view',
  'node.view',
  'keys.manage',
  'settings.manage',
];

const ROLE_PERMISSIONS = {
  owner: ALL_PERMISSIONS.slice(),
  developer: ['app.view', 'app.create', 'app.deploy', 'app.env.read', 'app.env.write', 'app.manage'],
  viewer: ['app.view'],
};

const CREATOR_PERMISSIONS = ['app.admin'];

function normalizeRole(raw) {
  const r = String(raw || '').toLowerCase();
  if (r === 'owner' || r === 'admin') return 'owner';
  if (r === 'developer' || r === 'member') return 'developer';
  return 'viewer';
}

function orgId() {
  const row = getDb().prepare('SELECT id FROM organizations ORDER BY id LIMIT 1').get();
  return row ? row.id : 1;
}

function getOrg() {
  return getDb().prepare('SELECT id, name, created_at FROM organizations ORDER BY id LIMIT 1').get() || { id: 1, name: 'My Organization' };
}

function loadUser(id) {
  const row = getDb().prepare('SELECT id, username, role FROM users WHERE id = ?').get(id);
  if (!row) return null;
  return { id: row.id, username: row.username, role: normalizeRole(row.role), org_id: orgId() };
}

function isAdminKeyUser(user) {
  return user && user.id === 0;
}

function appRow(repoName) {
  return getDb().prepare('SELECT repo_name, user_id FROM app_configs WHERE repo_name = ?').get(repoName);
}

function appExists(repoName) {
  return !!appRow(repoName);
}

function isCreator(user, repoName) {
  const row = appRow(repoName);
  return !!row && row.user_id != null && row.user_id === user.id;
}

function hasGrant(user, repoName) {
  return !!getDb().prepare('SELECT 1 FROM app_access WHERE repo_name = ? AND user_id = ?').get(repoName, user.id);
}

function hasAppAccess(user, repoName) {
  if (!user || !appExists(repoName)) return false;
  if (isAdminKeyUser(user) || user.role === 'owner') return true;
  return isCreator(user, repoName) || hasGrant(user, repoName);
}

function hasAppAccessById(userId, repoName) {
  if (userId === 0) return true;
  const user = loadUser(userId);
  return hasAppAccess(user, repoName);
}

function rolePermissions(role) {
  return ROLE_PERMISSIONS[normalizeRole(role)] || [];
}

function effectivePermissions(user, repoName) {
  const base = new Set(rolePermissions(user.role));
  if (repoName && user.role !== 'viewer' && isCreator(user, repoName)) CREATOR_PERMISSIONS.forEach((p) => base.add(p));
  return Array.from(base);
}

function check(user, permission, repoName) {
  if (!user) return { allowed: false, status: 401, reason: 'Authentication required' };
  if (isAdminKeyUser(user)) return { allowed: true, status: 200 };
  if (repoName) {
    if (!hasAppAccess(user, repoName)) return { allowed: false, status: 404, reason: 'App not found' };
    if (!effectivePermissions(user, repoName).includes(permission)) {
      return { allowed: false, status: 403, reason: `Your role (${user.role}) cannot do this` };
    }
    return { allowed: true, status: 200 };
  }
  if (!rolePermissions(user.role).includes(permission)) {
    return { allowed: false, status: 403, reason: `Your role (${user.role}) cannot do this` };
  }
  return { allowed: true, status: 200 };
}

function can(user, permission, repoName) {
  return check(user, permission, repoName).allowed;
}

function listAccessibleApps(user) {
  const db = getDb();
  if (isAdminKeyUser(user) || (user && user.role === 'owner')) {
    return db.prepare('SELECT repo_name FROM app_configs ORDER BY repo_name').all().map((r) => r.repo_name);
  }
  if (!user) return [];
  return db.prepare(`
    SELECT repo_name FROM app_configs WHERE user_id = ?
    UNION
    SELECT repo_name FROM app_access WHERE user_id = ? AND repo_name IN (SELECT repo_name FROM app_configs)
    ORDER BY repo_name
  `).all(user.id, user.id).map((r) => r.repo_name);
}

function describeUser(user) {
  const apps = {};
  for (const name of listAccessibleApps(user)) apps[name] = effectivePermissions(user, name);
  return {
    org: getOrg(),
    user: { id: user.id, username: user.username, role: user.role },
    permissions: rolePermissions(user.role),
    apps,
  };
}

function ownerCount() {
  return getDb().prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'owner'").get().c;
}

module.exports = {
  ROLES, ALL_PERMISSIONS, ROLE_PERMISSIONS,
  normalizeRole, orgId, getOrg, loadUser,
  appExists, isCreator, hasGrant, hasAppAccess, hasAppAccessById,
  rolePermissions, effectivePermissions, check, can,
  listAccessibleApps, describeUser, ownerCount,
};
