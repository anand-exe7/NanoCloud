// OWNER: Anand | docs/ADDONS.md §3 — Tamper-evident audit log
// SKELETON: not implemented and not wired into the app. Called by auditLogService.js (on insert)
// and src/routes/auditLog.js (verify endpoint). Switch: AUDIT_CHAIN=1, key: AUDIT_CHAIN_KEY.

function notImplemented(name) {
  throw new Error(`auditChain.${name}: not implemented`);
}

/** HMAC-SHA256(key, previousHash + canonical JSON of the entry). Returns a hex string. */
function computeEntryHash(previousHash, entry, key) {
  return notImplemented('computeEntryHash');
}

/** Add `prev_hash` and `hash` to an entry before it is inserted. Returns the entry. */
function chainEntry(entry) {
  return notImplemented('chainEntry');
}

/**
 * Re-compute the whole chain and compare.
 * Returns { intact, checked, first_broken_id } (first_broken_id is null when intact).
 */
function verifyChain() {
  return notImplemented('verifyChain');
}

/** One-time migration: chain the rows that already exist. Anything older cannot be proven. */
function migrateExisting() {
  return notImplemented('migrateExisting');
}

module.exports = { computeEntryHash, chainEntry, verifyChain, migrateExisting };
