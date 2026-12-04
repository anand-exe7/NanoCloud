# Sentinel — Project Update and Add-on Plan

Branch: `feat/sentinel-addons` · Repo: `vinoth12345678910/sentinl` · Team: **Vinoth**, **Mirudull**, **Anand**
Companion document: [`PLAN.md`](PLAN.md) (16-hour sprint plan and Vinoth's as-built notes).

---

## 1. What Sentinel is

A self-hosted mini-cloud: paste a GitHub repository link and Sentinel builds it in a container, gives it a live HTTPS link, streams logs, monitors it, and rolls back automatically when a deploy goes bad. It runs on one VPS you own, with no per-seat or bandwidth pricing.

**Spec we are building to:** *"Build, run, isolate, monitor and auto-roll back user repositories. Paste a link, get a live URL and live logs, detect a crash, send an alert, and restore the previous working version with one click."*

**Positioning:** Vercel-style deploys on your own server, with a safety net the big platforms do not give you: it blocks bad code before it ships, never replaces a working app with a broken one, and explains and recovers from what still goes wrong.

---

## 2. Where the project stands today

### Working before this sprint
GitHub import and webhook auto-deploy · Docker build and run · live HTTPS URL per app (nginx + certbot), custom domains, branch previews · live deployment logs (SSE) · encrypted env vars (AES-256-GCM) · one-click rollback · users, teams, quotas, audit log, rate limiting · Next.js dashboard (`frontend/`).

### Finished this sprint — Vinoth's part (merged into this repo)

| Feature | Notes |
|---|---|
| **Rollback fixes** | Pipeline rollback blocks never ran (a failing step exited under `set -e`); rollback lost env vars, limits and non-root user; per-deployment rollback ignored the chosen version; an unreachable backend killed the pipeline. All fixed with tests. |
| **Build limits** | Timeout, free-disk guard, smaller source snapshots, keep newest 5 snapshots/images (never the active or previous image). |
| **Pre-flight Guard** | Scans the cloned repo before the build: leaked keys and a missing Dockerfile are blocking; committed `.env`, hard-coded credentials and risky Dockerfile patterns are warnings. Switch: `GUARD_MODE=off\|warn\|block` (default `warn`). |
| **Safe Rollout** | A redeploy first runs the new image on a spare port; if unhealthy, the live app is untouched. Switch: `SAFE_ROLLOUT=1` (default off). |
| **Log redaction** | Keys, tokens, JWTs, URL credentials and `password=` values are masked in deployment logs. |
| **Versions API and signed rollback links** | `GET /apps/:repo/versions`, 24-hour signed links, Guard report endpoints. |
| **Tests** | `bash test/run-unit.sh` runs 9 suites, including real-container tests. |

### Still to build — core (the demo depends on these)

| Feature | Owner | Effort |
|---|---|---|
| Runtime app logs (`docker logs` API, live stream, Logs tab) | Mirudull | ~3 h |
| Crash detection (exit code, out-of-memory, restart loop, HTTP check) | Mirudull | ~3 h |
| **Flight Recorder:** autopsy saved on crash, auto-rollback, alert | Mirudull | ~5 h |
| Frontend pages: Autopsy, Logs tab, Versions/Roll Back list, Preflight report, rollback-link page, Alert settings | Anand | ~8 h |
| Alert service (Slack/Discord, with autopsy and rollback links) | Anand | ~3 h |
| Crash → rollback → alert end-to-end test and a demo repo with a "break it" commit | Anand | ~3 h |
| Merge, VPS test and release | Vinoth | ~3 h |
| README rewrite and cleanup (remove outdated claims and junk files, keep one UI) | Anand | ~2 h |

`frontend/` (Next.js) is the UI Express serves (`frontend/out`); `dashboard/` is the legacy UI and a removal candidate. Every new Next page needs a matching route line in `src/app.js`.

---

## 3. The seven add-ons (this branch)

Together they tell one story: **Sentinel checks before deploy, proves recovery, and explains and contains what still goes wrong.**

Rules for every add-on: it ships behind an environment switch that defaults to today's behaviour, it fails open (a problem in the add-on never fails a deploy), and it has a test before it is merged.

### 3.1 Env Drift Check — Vinoth, ~2 h
**Problem:** it works locally because `.env` is there, and crashes on the server because a variable was never set.
**How:** the Pre-flight Guard scans source for environment reads (`process.env.X`, `process.env["X"]`, `const { A } = process.env`, `os.environ`, `os.getenv`, `os.Getenv`), separates required reads (no default) from optional ones (`||`, `??`, defaults), and compares the names with the variables set for the app. Names only, never values. Well-known names (`NODE_ENV`, `PORT`, `PATH`) are ignored.
**User sees:** "`DATABASE_URL` is read at `src/db.js:3` but not set. [Add variable]".
**Where:** new `scanEnvDrift` in `src/services/preflightGuard.js`; the names come from the app's env file in `repos/<app>/.env.deployment`.
**Limits:** dynamic reads (`process.env[name]`) cannot be resolved; advisory only.

### 3.2 Dependency CVE Gate — Vinoth, ~3 h
**Problem:** packages with known vulnerabilities ship unnoticed.
**How:** the Guard reads `package-lock.json` (and pinned `requirements.txt`), sends the `package@version` list in one batch to the public OSV database, and records advisory id, severity and fixed version. Critical/high are blocking in `block` mode; medium/low are warnings.
**User sees:** "`lodash@4.17.15`: GHSA-xxxx (high), fixed in 4.17.21".
**Where:** new `scanDependencies` in the Guard. Switch: `GUARD_CVE=1` (default off).
**Limits:** known vulnerabilities only; needs outbound internet and sends only package names and versions; if OSV is unreachable it skips with a warning.

### 3.3 Chaos Drill — Vinoth (endpoint), Anand (button), uses Mirudull's autopsy, ~2 h
**Problem:** users must trust that recovery works until the real crash.
**How:** `POST /apps/:repo/chaos` kills the app container; crash detection notices, the autopsy is marked `drill: true`, the app recovers, and the UI shows a timeline with measured detection and recovery times.
**Safety:** owner/admin only, a confirm dialog that says the app will really be down, a rate limit (about one per 10 minutes), never during a deploy, alerts labelled "DRILL".
**Depends on:** Mirudull's crash detection.

### 3.4 Failure Playbooks — Mirudull, ~3 h
**Problem:** after a crash users get raw logs and have to guess the fix.
**How:** `diagnose(autopsy)` matches the exit code, OOM flag and log tail against rules and returns the likely cause, the fix and an action button:

| Signal | Diagnosis | Action |
|---|---|---|
| exit 137 / OOM | Out of memory (limit 512 MB) | show peak memory, suggest a higher limit |
| `EADDRINUSE`, or logs say "listening on 8080" while Sentinel expects 3000 | Port mismatch | "Set container port to 8080" |
| `ECONNREFUSED …:5432/3306/6379` | Database unreachable or not configured | open the env page |
| `process.env.X is undefined`, `KeyError: 'X'` | Missing env var `X` | env page with `X` pre-filled |
| `Cannot find module` | Missing dependency or wrong build | check build and lockfile |
| `EACCES` | App runs as uid 1000 and cannot write there | use `/tmp` or fix permissions |

**Where:** pure function stored on the autopsy; rendered on the autopsy page. Label results "likely"; test each rule with real log samples.

### 3.5 AI Review — Vinoth (~4 h), Anand (~1 h for the card)
**Problem:** rules cannot judge code (SQL built from user input, missing auth checks).
**How:** after the Guard passes with no secrets, Sentinel sends the size-capped diff (about 30 KB) since the last deployed commit to Claude, with secret-looking text masked and files like `.env` skipped, and asks for strict JSON `{ severity, file, line, issue, fix }`. The result appears in the report as `ai_review`, cached per commit hash.
**Switches:** `AI_REVIEW=1`, `ANTHROPIC_API_KEY` on the server, and a model setting. Off by default.
**Safety:** advisory only, never blocks; fails open on API errors or timeouts; repo contents are untrusted (prompt injection), so the model has no tools, output is shown as plain text and nothing acts on it automatically; opt-in because code leaves the server.
**Bonus:** the same call can explain a crash on the autopsy.

### 3.6 Quarantine / incident mode — Vinoth (backend), Anand (button), ~2 h
**Problem:** a compromised app (miner, backdoor): deleting it destroys evidence, leaving it running lets the attacker continue.
**How:** `POST /apps/:repo/quarantine` first saves evidence to `repos/<app>/quarantine/<timestamp>/` (`docker logs`, `docker diff`, `docker top`, `docker inspect`, a stats snapshot), then disconnects the container from its network and pauses it, turns off its restart policy, marks the app so `monitor.sh` skips it, writes an audit entry and sends an alert. A Release button reverses it.
**Needs agreement:** the `monitor.sh` change touches Mirudull's file.
**Limits:** not full forensics (no memory dump).

### 3.7 Tamper-evident audit log — Anand, ~2 h
**Problem:** after an incident, audit rows can be edited or deleted to cover tracks.
**How:** each entry stores `HMAC(secret, previous_hash + entry)`, forming a chain. A "Verify integrity" button re-computes the chain and reports the first mismatch ("entry #123 was altered"). Existing rows are chained at migration time; anything before that cannot be proven.
**Limits:** use a server-side key, so database access alone cannot rebuild the chain; someone with both can, so admins should copy the latest hash somewhere external.

---

## 4. Build order and cut order

1. Core first (Flight Recorder, frontend pages, alerts, VPS release). Add-ons only fit if the core lands early.
2. **Add-on build order, as confirmed by Vinoth:** 3.2 Dependency CVE Gate → 3.6 Quarantine → 3.7 Audit log → 3.4 Failure Playbooks → 3.1 Env Drift Check → 3.3 Chaos Drill → 3.5 AI Review. Each person builds their own items in this order.
3. **Cut order if time runs short** (independent of the build order): audit log, then Quarantine, then AI Review, then CVE Gate. Keep Failure Playbooks, Env Drift Check and Chaos Drill, which carry the demo.

| Add-on | Owner | Status |
|---|---|---|
| 3.2 Dependency CVE Gate | Vinoth | in progress (`feat/addon-cve-gate`) |
| 3.6 Quarantine | Vinoth + Anand | not started |
| 3.7 Tamper-evident audit log | Anand | not started |
| 3.4 Failure Playbooks | Mirudull | not started |
| 3.1 Env Drift Check | Vinoth | not started |
| 3.3 Chaos Drill | Vinoth + Anand | not started (needs Mirudull's crash detection) |
| 3.5 AI Review | Vinoth + Anand | not started |

Add-on effort is about 18 person-hours on top of the core; the 16-hour plan only carries part of it.

---

## 5. How we work

- **One branch per add-on**, named `feat/addon-<name>` (for example `feat/addon-env-drift`), cut from `feat/sentinel-addons` and merged back into it when finished. `feat/sentinel-addons` goes to `main` once the VPS test passes.
- **Small checked steps:** after each step run `bash test/run-unit.sh`, check syntax, then commit. Never commit a failing suite.
- **VPS-safe defaults:** new behaviour sits behind a switch that defaults to off or to today's behaviour. Fix a bug by writing a test that fails on the old code first.
- **Shared files** (`src/app.js`, `src/routes/apps.js`, `scripts/pipeline.sh`, `scripts/monitor.sh`): put new routes in a new route file and tell the others before editing.
- **Say what was not verified.** nginx and certbot steps can only be tested on the VPS.

### Release to the VPS
Keep the previous tar and run `scripts/backup.sh`. Build the tar without `node_modules`, `repos/`, `*.db`, `.env`, `.DS_Store` or `logs/`. Unpack on the VPS, run `npm ci --omit=dev` there (Mac-built `bcrypt` and `better-sqlite3` will not run on Linux), keep the VPS `.env` and database, run the SQLite migration, restart with PM2, then run `scripts/verify.sh` and `bash test/run-unit.sh`. Try changes on a throwaway app and subdomain first.

---

## 6. Demo script (about 2 minutes)

1. Paste a GitHub link and watch the live build and startup logs.
2. The Pre-flight report appears, including an Env Drift warning (and a CVE if enabled).
3. Open the live URL.
4. Push a broken commit: Safe Rollout rejects it and the live app keeps serving.
5. Press **Test my recovery** (Chaos Drill): the app dies, the alert arrives, and the autopsy page shows the cause and a one-click fix from the playbooks.
6. Show the rolled-back version serving and the rollback link in the alert.

---

## 7. Open items

- ~~Confirm the final list of seven add-ons~~ — confirmed by Vinoth (section 4 has the agreed order).
- Decide which add-ons are in scope given the core work (section 4).
- Decide the `monitor.sh` change for Quarantine with Mirudull.
- Decide whether AI Review ships on by default for the demo (recommended: off, enabled for the demo only).
- Merge Vinoth's work into the other branches so Mirudull and Anand build on the same code.
