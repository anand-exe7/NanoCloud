// OWNER: Vinoth | docs/ADDONS.md §5 — Env Drift Check
// SKELETON: not implemented and not wired into the app. Called by scripts/preflight-cli.js when
// GUARD_ENV_DRIFT=1. Names only: values are never read or reported.

function notImplemented(name) {
  throw new Error(`envDriftScanner.${name}: not implemented`);
}

/**
 * Find environment reads in one file's text.
 * Handles process.env.X, process.env["X"], const { A, B } = process.env (JS), os.environ / os.getenv
 * (Python), os.Getenv (Go). Returns [{ name, line, required }]; `required` is false when a default is
 * given (|| "x", ??, .get(x, default)). Dynamic reads (process.env[name]) are skipped.
 */
function extractEnvReads(text, extension) {
  return notImplemented('extractEnvReads');
}

/**
 * Scan a source tree and compare with the names already set for the app.
 * Ignores well-known names (NODE_ENV, PORT, PATH, HOME, ...).
 * Returns { warnings: [{ rule: 'missing-env-var', file, line, message, name }] }.
 */
function scanEnvDrift(sourceDir, setVariableNames) {
  return notImplemented('scanEnvDrift');
}

module.exports = { extractEnvReads, scanEnvDrift };
