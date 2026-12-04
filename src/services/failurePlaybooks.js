// OWNER: Mirudull | docs/ADDONS.md §4 — Failure Playbooks
// SKELETON: not implemented and not wired into the app. Called by flightRecorder.js when an
// autopsy is saved; the result is stored on the autopsy as `suggestions` and rendered by
// frontend/components/autopsy/FixSuggestions.js.
//
// Autopsy shape: docs/PLAN.md section 3.

function notImplemented(name) {
  throw new Error(`failurePlaybooks.${name}: not implemented`);
}

/**
 * Rules, most specific first. Each rule: { id, title, test(autopsy) -> boolean, explain(autopsy), action? }.
 * See the rule table in docs/ADDONS.md §4 (out of memory, port mismatch, database unreachable,
 * missing env var, missing module, permission denied). Empty until implemented.
 */
const RULES = [];

/**
 * Match an autopsy against RULES.
 * Returns [{ id, title, explanation, confidence: 'likely', action: { type, ...params } | null }].
 * `action.type` examples: 'set_container_port', 'open_env_page', 'raise_memory_limit'.
 */
function diagnose(autopsy) {
  return notImplemented('diagnose');
}

module.exports = { RULES, diagnose };
