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

## 3. The seven add-ons

Full specs (problem, how it works, what users see, limits, files, switches) are in [`ADDONS.md`](ADDONS.md). In the agreed build order:

| # | Add-on | Owner |
|---|---|---|
| 1 | Dependency CVE Gate | Vinoth |
| 2 | Quarantine / incident mode | Vinoth, Anand |
| 3 | Tamper-evident audit log | Anand |
| 4 | Failure Playbooks | Mirudull |
| 5 | Env Drift Check | Vinoth |
| 6 | Chaos Drill | Vinoth, Anand (uses Mirudull's autopsy) |
| 7 | AI Review | Vinoth, Anand |

Together they tell one story: **Sentinel checks before deploy, proves recovery, and explains and contains what still goes wrong.** Every add-on ships behind an environment switch that defaults to off, fails open, and has a test before it is merged.

---

## 4. Build order and cut order

1. Core first (Flight Recorder, frontend pages, alerts, VPS release). Add-ons only fit if the core lands early.
2. **Add-on build order, as confirmed by Vinoth:** 1 Dependency CVE Gate → 2 Quarantine → 3 Audit log → 4 Failure Playbooks → 5 Env Drift Check → 6 Chaos Drill → 7 AI Review. Each person builds their own items in this order.
3. **Cut order if time runs short** (independent of the build order): audit log, then Quarantine, then AI Review, then CVE Gate. Keep Failure Playbooks, Env Drift Check and Chaos Drill, which carry the demo.

| # | Add-on | Owner | Status |
|---|---|---|---|
| 1 | Dependency CVE Gate | Vinoth | built and tested (`GUARD_CVE=1`, off by default) |
| 2 | Quarantine | Vinoth + Anand | backend built and tested; Anand's button pending |
| 3 | Tamper-evident audit log | Anand | skeleton only |
| 4 | Failure Playbooks | Mirudull | built and tested (Mirudull's branch, merged); Anand's suggestions UI pending |
| 5 | Env Drift Check | Vinoth | built and tested (`GUARD_ENV_DRIFT=1`, off by default) |
| 6 | Chaos Drill | Vinoth + Anand | backend built and tested (`CHAOS_DRILL=1`); Anand's button pending |
| 7 | AI Review | Vinoth + Anand | backend built and tested (`AI_REVIEW=1`; not run against the live Claude API); Anand's card pending |

Add-on effort is about 19 person-hours on top of the core; the 16-hour plan only carries part of it.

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
