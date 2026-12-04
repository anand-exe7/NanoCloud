// OWNER: Anand | docs/ADDONS.md §3 — Tamper-evident audit log
// SKELETON: not imported anywhere yet. Add to frontend/pages/admin/audit.js.
//
// Props: { status, onVerify }   status = { intact, checked, first_broken_id } | null
// Show: a "Verify integrity" button; a green "Log intact (N entries checked)" or a red
// "Tampered at entry #<first_broken_id>". Also show the latest hash so admins can copy it somewhere
// external (the chain alone cannot prove anything against someone holding both the database and the key).

export default function AuditIntegrity({ status, onVerify }) {
  return null
}
