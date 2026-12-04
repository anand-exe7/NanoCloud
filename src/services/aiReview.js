// OWNER: Vinoth | docs/ADDONS.md §7 — AI Review
// SKELETON: not implemented and not wired into the app. Called by scripts/preflight-cli.js when
// AI_REVIEW=1. Needs ANTHROPIC_API_KEY on the server; model from AI_REVIEW_MODEL. Advisory only:
// it never blocks a deploy and fails open.
//
// Repo contents are untrusted (prompt injection): the model gets no tools, output is plain text,
// and nothing acts on it automatically.

function notImplemented(name) {
  throw new Error(`aiReview.${name}: not implemented`);
}

/**
 * Collect the changed files since the last deployed commit (size-capped, about 30 KB), skip .env and
 * binaries, and mask secret-looking text (see logRedaction.js). Returns [{ path, content }].
 */
function collectChangedFiles(sourceDir, previousCommit) {
  return notImplemented('collectChangedFiles');
}

/** Fixed prompt asking for strict JSON: [{ severity, file, line, issue, fix }]. */
function buildPrompt(files) {
  return notImplemented('buildPrompt');
}

/**
 * Review the change. Cached per commit hash.
 * Returns { status: 'ok' | 'unavailable' | 'skipped', model, findings: [{ severity, file, line, issue, fix }] }.
 */
async function reviewDiff(sourceDir, { previousCommit, commit, model } = {}) {
  return notImplemented('reviewDiff');
}

module.exports = { collectChangedFiles, buildPrompt, reviewDiff };
