# Sentinel — Round 2 Roadmap (mentor feedback)

**Scope change:** "quantum encryption" is **out of scope** (real quantum encryption needs special hardware and cannot be done honestly in software right now). The **frontend is now planned together with every backend step**, so each feature ships with its screen.

## MVP cut (smallest version, about 10 hours)

Goal: the **founder + 5 members** story working end to end. Nothing else.

| # | MVP item | Backend | Frontend | Hours |
|---|---|---|---|---:|
| 1 | **Roles and one organization:** Owner, Developer, Viewer; invite link; per-person app access; one `authorize()` check on every route; Viewers never see env values | org, members, invites, permission middleware | **Members** page (invite, change role), accept-invite page, role badge, buttons hidden by role, 403 message | 5 |
| 2 | **Main dashboard:** app status table and recent activity, showing each person only the apps they can reach; sidebar that changes by role | one summary API | main dashboard, role-aware sidebar | 2 |
| 3 | **Activity trail (bare minimum):** log every change with the IP, and log denied attempts | logging middleware, list API | simple **Trail** table (no filters yet) | 1.5 |
| 4 | **Key fix (no screen):** the master key is stored in a file instead of being random on each start, so saved secrets survive a restart | fix `encryption.js` only | none | 1 |
| | Tests and a quick demo script | | | 0.5 |
| | **MVP total** | | | **~10 h** |

### Who builds what

| # | Item | Owner | Hours |
|---|---|---|---:|
| 1 | Roles and one organization (backend + Members/invite pages) | **Claude** (built first, in this repo) | 5 |
| 2 | Main dashboard and role-aware sidebar | **Vinoth** | 2 |
| 3 | Activity trail (IP logging, denied attempts, Trail table) | **Anand** | 1.5 |
| 4 | Key fix (`encryption.js` master key file) | **Anand** | 1 |

Items 2, 3 and 4 can start **at the same time as item 1**, because they only need the small contract below. Item 4 does not depend on item 1 at all.

### The contract between item 1 and items 2 and 3

Item 1 will provide these. Build against them now; they will not change.

| Piece | Where | What it gives you |
|---|---|---|
| `req.user.role` and `req.user.org_id` | set by the auth middleware | `owner`, `developer` or `viewer`, and the organization id |
| `authorize(permission, { app })` | `src/middleware/authorize.js` | route middleware. Answers 403 and records a **denied** event when not allowed |
| `listAccessibleApps(user)` | `src/services/accessService.js` | the app names this user may see (all for the Owner, assigned ones otherwise) |
| `GET /orgs/me` | new route | `{ org, role, permissions: [...], apps: [...] }` for the frontend's `useCan()` and the sidebar |
| `trailService.record({ user, action, app, result, ip })` | `src/services/trailService.js` (**Anand** writes it; item 1 only calls it) | one place that writes a trail entry. Until it exists, item 1 calls a no-op with the same name |

Permissions used in the MVP: `app.view`, `app.deploy`, `app.env.read`, `app.env.write`, `members.manage`, `trail.view`.

**Optional add-on, +1.5 h:** the free public URL (Cloudflare tunnel switch and a link to copy). Cheap and good in a demo, so add it if time allows.

**Left out, on purpose:** quantum encryption (not possible), blue-green, canary, node logs, security audit scan, the key manager screen and key rotation, trail filters and export, team-based access (access is per person), an Admin role separate from Owner, named Cloudflare tunnels.

**Honest note:** with only an Owner, Developer and Viewer, "Admin" is folded into Owner for now. The permission matrix below still describes the full version.

---

Round 1 is done. The mentor (from the AWS world) asked for the features below. This plan maps each one to what a real AWS user would expect, says honestly what we can and cannot deliver, and orders the work so the **most valuable and most dependent things come first**.

Rule for this plan, same as the judge Q&A: no bluff. Where a request cannot be done literally, it says so and gives the real, defensible version.

---

## 1. What the mentor asked for, and what we will build

| # | Mentor's request | AWS equivalent | What we will really build | Honest note |
|---|---|---|---|---|
| 1 | **Cloud audit skill** | Trusted Advisor / Inspector / Security Hub | **Security Audit scan:** one button checks the server and every app against a checklist (root containers, no HTTPS, secrets in env, exposed ports, stale keys, users with too much access, backups missing) and gives a score with fixes. | *Assumed meaning, please confirm.* If "skill" means a Claude skill/agent that explains the findings, that is a small add-on on top. |
| 2 | **Canary deployment** | CodeDeploy canary / ALB weighted targets | Send 10% of traffic to the new version, watch it, then 50%, then 100%, with **automatic abort** if it fails. | Needs nginx and a domain per app. Judged by health checks and 5xx rate, not by business metrics. |
| 3 | **Blue-green deployment** | CodeDeploy blue/green | Run the new version (green) beside the live one (blue), verify, then **switch traffic instantly** and keep blue for instant rollback. | Real zero-downtime switch. This also finally delivers what round 1 only did as "verify then replace". |
| 5 | **Free public URL (Cloudflare tunnel)** | CloudFront / API Gateway endpoint | One toggle per app: Sentinel starts a **Cloudflare Tunnel** and shows a public `https://….trycloudflare.com` URL. No domain, no open ports, no cost. | Quick tunnels are for demos and testing: the URL changes on restart and there is no uptime promise. Stable URLs need a free Cloudflare account + domain (named tunnel). Needs the `cloudflared` program installed. |
| 6 | **Extensive role-based access** | IAM | Organizations with **Owner, Admin, Developer, Viewer** roles, per-app permissions, invites, and every route enforced. Fixes the "any user can reach any app" gap we documented. | Section 3 shows the founder + 5 members scenario. |
| 7 | **Key management system** | KMS | A **key manager**: master key kept off the database, a separate data key per secret, versions, **rotation**, and an audit record for every key use. Replaces today's single `ENCRYPTION_KEY`. | Software KMS on one server. Not an HSM. Say so. |
| 8 | **"Cloud trial"** | **CloudTrail** | **Activity Trail:** every action (who, what, when, from which IP, allowed or denied) searchable and exportable, and tamper-evident (we already have the hash chain). | *Assumed CloudTrail.* Today the IP column is always empty: this fixes that. |
| 9 | **Main dashboard** | AWS Console home | **Organization dashboard** for the founder: every app's health, recent deploys, incidents, team activity, security score. A member sees only their own apps. | |
| 10 | **Admin dashboard** | IAM + Organizations console | Members, roles, invites, keys, audit scan, activity trail, node logs in one admin area. | |
| 11 | **Node logs** | CloudWatch Logs (+ host metrics) | **Server ("node") logs viewer:** Sentinel, pipeline, nginx, Docker events and container logs in one searchable view, with level and source filters and retention. Admin only. | *Assumed "node" = the server.* One node only. |

AWS naming helps in the demo: **IAM, KMS, CloudTrail, CloudWatch, Trusted Advisor, CodeDeploy** each have a Sentinel counterpart, on one small server.

---

## 2. What already exists (we build on it, not from scratch)

| Exists | Where | Gap for round 2 |
|---|---|---|
| Users with `role` (`owner`/`admin`/`member`/`viewer`) | `users` table, `requireRole` | Roles are global and loosely used. No organization concept. |
| Teams and team members | `teams`, `team_members`, `routes/teams.js` | Teams do **not** grant access to apps. |
| Per-app owner (`app_configs.user_id`) | `requireAppOwnership` | One owner only. This is the "any user reaches any app" gap in `SECURITY_AUDIT.md`. |
| Audit log + tamper-evident chain | `auditLogService`, `auditChain` | `ip_address` is always `NULL`. Only some actions are logged. No search/export. |
| AES-256-GCM secret encryption | `services/encryption.js` | One key from `ENCRYPTION_KEY`; if unset it is **random on every start**, so stored secrets become unreadable after a restart. Key is cut with `.slice(0, 32)`. Must be fixed first. |
| Verify-then-replace rollout on a spare port | `deploy.sh`, `SAFE_ROLLOUT=1` | Foundation for blue-green. No nginx switch. |
| nginx config per app + HTTPS | `scripts/nginx-config.sh` | Needs upstream switching and weights. |
| Alerts, autopsies, status page, quarantine, chaos | round 1 | Reused for canary abort and the security score. |

---

## 3. The startup scenario you described

**Acme (a startup): 1 founder + 5 team members.**

```
Organization: Acme
 ├─ Founder (Owner)       full control: roles, keys, billing-style settings, delete org, all apps
 ├─ Admin        (0–2)    manage members and apps, view trail and node logs, cannot delete the org or change the founder
 ├─ Developer × 3         deploy, roll back, view logs and autopsies, edit env vars — only on apps they are assigned
 └─ Viewer × 2            read-only: see apps, status, logs; cannot deploy, change env vars or see secrets
```

How it works:
1. The founder creates the organization and **invites** members with a one-time invite link (we have no email server, so the founder copies the link; honest limitation). A role is chosen at invite time.
2. Apps belong to the **organization**. Access is granted **per app** to a person or a team (for example "Backend team can deploy `api`; Frontend team can deploy `web`").
3. **Environment variable values and keys are hidden** from Viewers and shown only to Developers of that app and above.
4. The **founder-only actions** are protected by a second confirmation: delete app, change roles, rotate master key, disable audit.
5. Every action lands in the Activity Trail, including **denied** attempts.

**Permission matrix (first version)**

| Action | Owner | Admin | Developer (assigned app) | Viewer |
|---|:-:|:-:|:-:|:-:|
| View apps, status, logs | ✓ | ✓ | ✓ | ✓ |
| Deploy / redeploy | ✓ | ✓ | ✓ | – |
| Roll back | ✓ | ✓ | ✓ | – |
| Edit env vars (see values) | ✓ | ✓ | ✓ | – |
| Canary / blue-green controls | ✓ | ✓ | ✓ | – |
| Public tunnel on/off | ✓ | ✓ | ✓ | – |
| Quarantine, chaos drill | ✓ | ✓ | – | – |
| Invite / change roles | ✓ | ✓ (not Owner) | – | – |
| Key management, rotation | ✓ | – | – | – |
| Activity Trail, node logs, security audit | ✓ | ✓ | – | – |
| Delete app / organization | ✓ | – | – | – |

---

## 4. Dashboards ("printouts" — wireframes to confirm)

*You mentioned the "printout" of the main and admin dashboards. These are my wireframes of what we will build; tell me if the mentor's printout looks different and I will change them.*

**Main dashboard (everyone, filtered by access)**
```
┌ Acme ─────────────────────────────────────────────  [Founder ▾] ┐
│ Apps 8 │ Healthy 7 │ Incidents 24h 1 │ Deploys today 5 │ Score 82 │
├───────────────────────────────────────────────────────────────────┤
│ APPS                         status   version  strategy  public   │
│ api                          ● up     v14      canary 50%  ↗      │
│ web                          ● up     v9       blue-green  ↗      │
│ worker                       ▲ degr.  v3       standard    –      │
├──────────────────────────────┬────────────────────────────────────┤
│ RECENT ACTIVITY              │ SECURITY SCORE   82/100            │
│ maria deployed api (canary)  │ ✗ 2 apps run as root               │
│ raj rolled back web          │ ✗ key not rotated in 90 days       │
│ ✗ tom denied: env.read       │ ✓ HTTPS on all public apps         │
└──────────────────────────────┴────────────────────────────────────┘
```

**Admin dashboard (Owner / Admin)**
```
Members │ Roles & access │ Keys (KMS) │ Activity Trail │ Node logs │ Security audit │ Settings
- Members:   table of people, role, apps they can reach, last active, [Invite], [Change role], [Remove]
- Keys:      key list, version, created, last rotated, last used, [Rotate]   (Owner only)
- Trail:     filterable table (who / action / app / result / IP / time) + export, "Log intact" badge
- Node logs: source + level filters, live tail, search, download
- Audit:     score, failed checks with fix steps, history of scans
```

---

## 5. Build order (dependencies decide it)

```
A. Foundations ─┬─ 1 Key manager fix (KMS core)   ← secrets are unsafe until this is done
                └─ 2 RBAC + organizations         ← every later feature checks permissions
B. Visibility  ─── 3 Activity Trail (CloudTrail)  ← records everything below
                ─── 4 Dashboards (main + admin)
C. Exposure    ─── 5 Cloudflare Tunnel
D. Delivery    ─── 6 Blue-green  →  7 Canary      ← canary reuses blue-green's traffic switch
E. Hardening   ─── 8 Node logs
                ─── 9 Security Audit scan          ← easiest to build last, it checks everything above
```

### Hour estimates: backend and frontend together

One focused builder. The 3-person team can split B/C/E.

| Step | Backend work | BE h | Frontend work | FE h |
|---|---|---:|---|---:|
| 1 | **Key manager (KMS core):** master key file/env (never random), data-key-per-secret (envelope), versions, rotation, key-use audit, migration of existing secrets | 3 | Admin → **Keys** page: key list, version, last rotated/used, Rotate (confirm), "key never rotated" warning | 1 |
| 2 | **RBAC + organizations:** org/members/invites, roles, permission matrix, one `authorize()` middleware on **every** route, per-app grants, hide secrets from Viewers, migrate existing apps to a default org | 5 | **Members** page (list, invite link, change role, remove), **per-app access** panel, **accept-invite** page, role badge in the header, `useCan()` hook so buttons a role cannot use are hidden/disabled, friendly **403** state | 3 |
| 3 | **Activity Trail:** log every mutating call, IP + user agent, denied attempts, search/filter/export API, extend the hash chain | 2.5 | Admin → **Activity Trail** page: filters (who/action/app/result), "Log intact" badge, export, row details | 1.5 |
| 4 | **Summary APIs** for the dashboards (org overview, filtered per user) | 1 | **Main dashboard** (cards, app table, recent activity, score card) and **Admin dashboard** shell, **role-aware sidebar** (members never see admin links) | 4 |
| 5 | **Cloudflare Tunnel:** per-app toggle, supervised `cloudflared`, URL capture, auto-stop, `cloudflared` presence check | 2 | App → **Public URL** tab: on/off switch, copy link, "temporary URL" warning, "install cloudflared" help state | 1 |
| 6 | **Blue-green:** two containers on separate ports, nginx upstream switch, instant switch back, state in `repos/<app>/` | 3.5 | App → **Deploy strategy** tab: strategy picker, blue/green status cards, **Switch** and **Switch back** buttons with confirm | 1.5 |
| 7 | **Canary:** weighted nginx split (10→50→100), step promotion, auto-abort on health/5xx | 3 | Canary panel: traffic-split bar, step progress, **Promote** / **Abort** buttons, abort reason | 1.5 |
| 8 | **Node logs:** collectors (Sentinel, pipeline, nginx, Docker events), searchable store, retention | 2 | Admin → **Node logs** page: source and level filters, search, live tail, download | 1.5 |
| 9 | **Security Audit scan:** checklist engine, ~15 checks, score, fix hints, history | 2 | Admin → **Security audit** page: score ring, failed checks with fix steps, scan history, "Scan now" | 1.5 |
| – | Tests (unit + API + real-Docker e2e for blue-green/canary) and a frontend build check for each new page | incl. | | incl. |
| – | README, judge Q&A update, demo script | 1.5 | | |
| | **Totals** | **~24.5** | | **~16.5** |
| | **Grand total** | | | **~41 h** |

**"All day" reality check:** 41 h is more than one day for one person. Split by priority:

| Tier | Steps (backend + frontend) | Hours | Why |
|---|---|---:|---|
| **Must: day 1** | 1 Key manager, 2 RBAC + orgs, 3 Activity Trail, 4 Dashboards | ~21 | The founder + 5 members story and the AWS-style core (IAM, KMS, CloudTrail, console). It also removes our biggest documented security gap. |
| **Should: day 2** | 5 Cloudflare Tunnel, 6 Blue-green, 8 Node logs | ~11.5 | Visible, demo-friendly, each independent. |
| **Then** | 7 Canary, 9 Security Audit scan | ~8 | Canary needs blue-green first. The audit scan needs everything else to check. |

Day 1 is itself ~21 h of work, so even the Must tier needs two people, or two days for one. If the demo comes first, **cut canary first**, then the audit scan.

### Frontend plan (so the UI keeps pace with every step)

**Shared pieces, built once in step 2 and reused by every later page:**
- `useCan(permission, app?)`: asks "may I?" using the permissions the server returns for the signed-in user. The UI hides or disables what a role cannot do. The **server still enforces it**; the UI is only a convenience.
- A **role badge** and the current organization in the header.
- A reusable **403 / "ask your admin"** state, and an **empty state** for apps a member has no access to.
- A **role-aware sidebar**: Viewers and Developers see Dashboard, Apps and Activity; Admins also see the Admin area; Owners also see Keys.

**New pages and tabs**

| Where | Page / tab | Visible to |
|---|---|---|
| `/dashboard` | Main dashboard (filtered to what you can access) | everyone |
| `/dashboard/apps/<app>` → **Public URL** | Cloudflare tunnel switch | Developer and up |
| `/dashboard/apps/<app>` → **Deploy strategy** | Standard / blue-green / canary controls | Developer and up |
| `/dashboard/apps/<app>` → **Access** | who can reach this app | Admin and up |
| `/admin/members` | members, invites, roles | Admin and up |
| `/admin/keys` | key manager | Owner |
| `/admin/trail` | activity trail | Admin and up |
| `/admin/nodelogs` | node logs | Admin and up |
| `/admin/audit-scan` | security audit | Admin and up |
| `/invite/<token>` | accept an invite (public, signs the person up) | invitee |

**Done means:** each page has loading, empty, error and "no permission" states; works at phone width; is added to the static export checks in `frontend/test/verify-build.js`; and is checked in the browser as a Founder, a Developer and a Viewer.

---

## 6. Key design decisions

1. **Organizations, not just teams.** One organization per Sentinel install at first (a default org is created from existing users). Multi-org is not needed for a startup and would double the work.
2. **One permission check.** A single `authorize('app.deploy', repoName)` used by every route, so a missing check is a bug we can test for in one place. A test lists every route and fails if one has no check.
3. **Deny by default.** A new route without a permission declared returns 403.
4. **Envelope encryption.** A master key (KEK) wraps a random data key (DEK) per secret. Rotating the master key re-wraps DEKs; it never needs re-encrypting every secret.
5. **Traffic switching through nginx.** Blue-green and canary both change one upstream file and reload nginx; rollback is switching the file back.
6. **Everything new is opt-in and fails safe** where it can: tunnel off by default, canary/blue-green chosen per app, audit scan read-only.

## 7. Risks and honest limits

| Risk | Impact | Mitigation |
|---|---|---|
| RBAC touches every route | Regressions in 90+ existing tests | Do it second, keep the old behaviour for existing data via the default org, run the full suite after each batch |
| Canary needs real traffic to be meaningful | Demo with no traffic proves nothing | Provide a small traffic generator in the demo |
| Cloudflare quick tunnels are not for production | URL changes, no uptime promise | Label it clearly; document the named-tunnel path |
| `cloudflared` must be installed | Feature unavailable otherwise | Detect and show "install cloudflared" instead of failing |
| Software KMS on one server | Whoever has root has the master key | State it; recommend keeping the master key file readable only by the Sentinel user |
| Invites without email | Founder must share the link | Say so; email can be added later |
| 41 h of work in one day | Quality drops | Tiers above, with canary and audit scan as the explicit cuts |

## 8. Things to say to the mentor (and things not to)

- **Say:** "IAM-style roles", "KMS-style envelope encryption", "CloudTrail-style activity trail", "blue-green with an instant switch".
- **Do not say:** "quantum encryption" or "quantum-proof" (we do not claim it), "enterprise-grade IAM", "HSM". We are small, single-server and honest about it.

## 9. Questions to confirm before building

1. **"Cloud audit skill"**: do you mean (a) a security-posture scan like Trusted Advisor (my assumption), or (b) a Claude skill that explains audit findings?
2. **"Cloud trial"**: CloudTrail (activity trail), as assumed?
3. **"Node logs"**: logs of the server Sentinel runs on (Sentinel, nginx, Docker), as assumed?
4. **The printout:** is there a mentor's sketch of the main and admin dashboards I should match instead of my wireframes?
5. **Day plan:** build the **Must** tier first (Key manager → RBAC/orgs → Trail → Dashboards), as proposed?
