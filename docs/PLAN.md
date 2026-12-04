# Sentinel Mini-Cloud — 16-Hour Delivery Plan

> Current status and the seven add-on specs live in [`PROJECT_UPDATE.md`](PROJECT_UPDATE.md).

Team: **Vinoth**, **Mirudull**, **Anand** (all full-stack).
Budget: **16 hours × 3 people ≈ 48 person-hours.**
Workflow: build and test locally → tar → unpack on the VPS → `npm ci` → PM2 restart.

Spec being met: *"A self-hosted platform that builds, runs, isolates, monitors and auto-rolls back user repositories. Paste a GitHub link → build in an isolated box → live URL → live startup logs → detect a crash → alert → one-click rollback."*

---

## What changed since this plan was written

| Area | Change |
|---|---|
| **Repository** | The code now lives in `vinoth12345678910/sentinl` (fresh history). The original `Sentinel` repo is untouched. Work continues in `sentinl`. |
| **Branches** | `main` = the imported code. `feat/sentinel-addons` = documents and skeletons for the add-ons. `feat/addon-<name>` = one branch per add-on (first one: `feat/addon-cve-gate`, work in progress). |
| **Vinoth's core part** | Finished and tested: rollback fixes, build limits, Pre-flight Guard, Safe Rollout, log redaction, versions API, signed rollback links. See section 10. Run all tests with `bash test/run-unit.sh`. |
| **Safe Rollout** | Built as *verify, then replace* (the new version is proven healthy on a spare port before it replaces the live one), not as a warm standby with an nginx switch. The nginx switch stays a stretch item. |
| **Rollback links** | The API is `GET` / `POST /rollback-links/:token`; the page for the link is `/rollback/:token` (Anand). |
| **Versions API** | Fields are `image_available`, `active` and `previous`. There is no `warm` field. |
| **New deployment state** | `FAILED_AT_PREFLIGHT` (the Guard blocked the deploy). Style it as a failure in the UI. |
| **Four existing bugs fixed** | Pipeline rollback never ran; rollback lost env vars, limits and non-root user; per-deployment rollback restored the wrong version; an unreachable backend killed the pipeline. |
| **Seven add-ons** | Specified in [`ADDONS.md`](ADDONS.md), with skeleton files in the repo (no logic yet). |
| **Still open** | Mirudull's core (runtime logs, crash detection, Flight Recorder), Anand's core (frontend pages, alerts, tests, README, release), the VPS test, and the add-ons. |

---

## 0. Repository state at planning time

- Branch: `main` (only branch; there is no `domain` branch). Remote: `origin` (GitHub).
- Working tree clean except untracked `.DS_Store` files. Nothing unpushed, nothing stashed.
- **Served UI is the Next.js app in `frontend/`** (static export `frontend/out`, wired in `src/app.js`). `dashboard/` is the legacy static UI and is a removal candidate (Phase 0).
- Every new Next page needs a matching `app.get(...)` line in `src/app.js` (static export, no server router).

---

## 1. Current status vs the spec

### Mostly done (works; small fixes only)

| Feature | Where |
|---|---|
| GitHub link → deploy (import, webhook auto-deploy) | `src/routes/github.js`, `src/routes/webhook.js` |
| Clone, build, run in Docker | `scripts/clone_pull.sh`, `build.sh`, `deploy.sh` |
| Live link per app (nginx subdomain, HTTPS, custom domains, branch previews) | `nginx-config.sh`, `provision-ssl.sh` |
| Live deployment logs (SSE) | `src/routes/deploymentStream.js` |
| Secret keys (AES-256-GCM env vars) | `src/services/encryption.js`, `src/routes/env.js` |
| One-click rollback (API + buttons) | `src/routes/apps.js` |
| Users, teams, quotas, audit log, rate limiting | `src/routes`, `src/middleware` |

### Partially done

| Feature | What is missing |
|---|---|
| Crash detection | Only HTTP 200 check every 30s. No exit code / OOM / restart-loop detection. |
| Alerts | One raw webhook (`ALERT_WEBHOOK_URL`, undocumented); only on failed/rolled-back deployments; not on post-deploy crashes. |
| Runtime isolation | Mem/CPU/non-root/caps set; shared Docker network; no PID/disk limits. |
| Rollback depth | Only one previous image; per-deployment rollback must be verified to restore the *chosen* image. |
| Monitoring | Live `docker stats` only, no history. |

### Not done

| Feature |
|---|
| Live logs of the **running app** (`docker logs`) |
| Isolated/limited **build** (runs on host, unlimited) |
| Auto-detect / generate a Dockerfile |
| Non-GitHub repos |
| Zero-downtime deploy (old container removed before new starts) |
| Real automated tests |
| Repo cleanup (junk files, two UIs, outdated README) |

---

## 2. The three standout features (USPs)

Positioning: *Vercel / Render / Fly show a red status and raw logs. Sentinel blocks bad code before it ships, deploys without downtime, and explains and recovers from what slips through — on your own VPS, no per-seat pricing.*

### USP 1 — Flight Recorder (crash autopsy) — owner: Mirudull

On crash: record an **autopsy** (reason, exit code, OOM flag, last 200 log lines, CPU/mem before the crash, diff vs last good commit) → auto-rollback → alert with a link to the autopsy page.

Stubs: `src/services/flightRecorder.js`, `src/services/runtimeLogService.js`.
UI (Anand): `frontend/components/autopsy/*`.

### USP 2 — Pre-flight Guard (stop bad deploys before they build) — owner: Vinoth

Before any build: scan for leaked secrets, flag risky Dockerfiles (root user, `curl | sh`, remote `ADD`, privileged), block or warn. Redact secret values from streamed logs and autopsies.

Stubs: `src/services/preflightGuard.js`, `src/services/logRedaction.js`.
UI (Anand): `frontend/components/preflight/PreflightReport.js`.

### USP 3 — Safe Rollout (verify before replace, one-click rollback) — owner: Vinoth

New version starts on a spare port and must pass health checks BEFORE it replaces the live one, so a broken build never takes down a working app. Alert messages carry a signed one-click Roll Back link. (A true zero-downtime nginx upstream switch is a stretch item, not built; see section 10.)

Stub: `src/services/safeRollout.js`.
UI (Anand): `frontend/components/versions/VersionList.js`.

### Stretch — Auto Status Page (Anand) · optional AI root-cause (Mirudull)

Public per-app status page with uptime and incidents from autopsies. Stub: `src/services/statusPageService.js`. AI root cause (Claude API on the autopsy) is behind a setting; do only if hour 9 is green.

---

## 3. Shared contracts (agree in hour 0–1, do not change afterwards)

### Autopsy record (JSON, stored in SQLite, served by the API)

```json
{
  "id": "aut_...",
  "deployment_id": "...",
  "repo_name": "my-app",
  "detected_at": "ISO-8601",
  "reason": "oom | exit_code | restart_loop | health_fail",
  "exit_code": 137,
  "oom_killed": true,
  "log_tail": ["last 200 lines, redacted"],
  "metrics": { "cpu_percent": 0, "mem_percent": 0, "samples": [] },
  "commit": { "bad": "sha", "good": "sha", "changed_files": [], "diff_stat": "" },
  "rolled_back_to": "deployment id or null",
  "rollback_status": "pending | success | failed | none",
  "alert_sent": false
}
```

### New endpoints

| Method + path | Owner | Purpose |
|---|---|---|
| `GET /apps/:repo/logs?tail=200` | Mirudull | Running app's recent logs |
| `GET /apps/:repo/logs/stream` (SSE) | Mirudull | Running app's live logs |
| `GET /apps/:repo/autopsies`, `GET /autopsies/:id` | Mirudull | Autopsy list / detail |
| `POST /apps/:repo/preflight` | Vinoth | Dry-run guard scan; report is also attached to each deployment |
| `GET /apps/:repo/versions` | Vinoth | Past versions available to roll back to |
| `POST /apps/:repo/deployments/:id/rollback` | existing | Verify it restores the chosen image |
| `GET/PUT /apps/:repo/alerts`, `POST /apps/:repo/alerts/test` | Anand | Alert channel settings |
| `GET` / `POST /rollback-links/:token` | Vinoth | Describe (read-only) / perform a one-click rollback from an alert. The UI page for the link is `/rollback/:token` (Anand) and calls these. |
| `GET /status/:repo` (public) | Anand | Status page data (stretch) |

### Preflight report

```json
{ "passed": true, "blocking": [], "warnings": [{ "rule": "root-user", "file": "Dockerfile", "line": 3, "message": "..." }] }
```

---

## 4. Per-person plan (current)

Legend: ✅ done · ⏳ in progress · ☐ not started. Add-on numbers refer to [`ADDONS.md`](ADDONS.md).

### Vinoth — deploy engine, Guard, Safe Rollout; owns add-ons 1, 2, 5, 6, 7

**Done ✅**
- ✅ Rollback fixes (pipeline rollback, env/limits on rollback, chosen-version rollback, backend-blip tolerance)
- ✅ Build limits and cleanup (`build.sh`)
- ✅ Pre-flight Guard (`GUARD_MODE`) with log redaction
- ✅ Safe Rollout (`SAFE_ROLLOUT`), versions API, signed rollback links, Guard report endpoints
- ✅ 9 test suites (`bash test/run-unit.sh`)
- ✅ **Add-ons 1, 2, 5, 6 and 7 (backend)**, each behind its own switch (off by default) and tested: CVE Gate, Quarantine, Env Drift Check, Chaos Drill, AI Review. `bash test/run-unit.sh` now runs 22 suites. See [`ADDONS.md`](ADDONS.md) for the notes from each build.

**Still to do**

| # | Task | Files | Est. |
|---|---|---|---|
| 1 | Push the branches and tell Mirudull and Anand to pull | — | 0.2 h |
| 2 | ✅ **Add-on 1, CVE Gate** — done | `scripts/preflight-cli.js`, `src/routes/versions.js`, `.env.example`, `test/run-unit.sh` | done |
| 3 | ✅ **Add-on 2, Quarantine** backend — done. Still to do: **tell Mirudull about the small `monitor.sh` change** (one skip block) before merging | `src/services/quarantineService.js`, `src/routes/quarantine.js`, `scripts/monitor.sh`, `scripts/start-monitors.sh`, `scripts/pipeline.sh`, `scripts/rollback.sh`, `src/app.js` | done |
| 4 | ✅ **Add-on 5, Env Drift Check** — done | `src/services/envDriftScanner.js`, `scripts/preflight-cli.js` | done |
| 5 | ✅ **Add-on 6, Chaos Drill** endpoint — done. Mirudull should call `chaosService.activeDrill()` in the Flight Recorder to mark drill autopsies | `src/services/chaosService.js`, `src/routes/chaos.js`, `src/app.js` | done |
| 6 | ✅ **Add-on 7, AI Review** backend — done (adds the `@anthropic-ai/sdk` dependency; first live review still to be tried on a throwaway app with a real key) | `src/services/aiReview.js`, `scripts/preflight-cli.js`, `.env.example`, `package.json` | done |
| 7 | ☐ Hour-9 integration with Mirudull: his crash handler calls the rollback; his autopsy uses `logRedaction`; protect rollback images | `src/services/flightRecorder.js` (his), `scripts/pipeline.sh` | ~1 h |
| 8 | ☐ **VPS test and release:** keep the previous tar, build the tar, `npm ci` on the VPS, `bash test/run-unit.sh`, throwaway app first (checklist in section 10) | release steps | ~3 h |

Proposed (needs your OK): take the end-to-end test and demo repo from Anand's list (~3 h), since Anand is the most loaded.

### Anand — frontend first, then alerts, tests and release; owns add-on 3

**Already available to build against (Vinoth's APIs):** `GET /apps/:repo/versions`, `POST /apps/:repo/deployments/:id/rollback`, `POST .../rollback-token`, `GET` / `POST /rollback-links/:token`, `GET /apps/:repo/preflight/:deploymentId`, `POST /apps/:repo/preflight`, state `FAILED_AT_PREFLIGHT`. Five empty component stubs already exist in `frontend/components/`.

| Phase | Work | Est. |
|---|---|---|
| 1. Foundation | Keep `frontend/` as the one UI and stop relying on `dashboard/`; add the route lines for new pages in `src/app.js`; add mock-data helpers in `frontend/lib/`; show `FAILED_AT_PREFLIGHT` as a failure | ~2 h |
| 2. Core pages (on mock data, then the real API) | Versions / Roll Back list (`VersionList`), Preflight report panel (`PreflightReport`), the rollback-link page `/rollback/[token]` (shows the GET result, calls POST only on a button press), Autopsy page (`AutopsyTimeline`), Logs tab (`LogsTab`), Alert settings page (`AlertSettings`) | ~8 h |
| 3. Alerts backend | `alertService`: Slack/Discord, crash and rolled-back events, autopsy link, rollback link (`safeRollout.createRollbackToken`), "DRILL" label; alert settings API; document `ALERT_WEBHOOK_URL` in `.env.example` | ~3 h |
| 4. Tests and demo | End-to-end test: deploy → break → auto-rollback → alert; demo repo with a "break it" commit (proposed to move to Vinoth) | ~3 h |
| 5. Docs and release | README rewrite (it still says "no database, single-user"), delete junk files (`scripts/build.sh.bak`, the zip, the empty `*.db`), release tar script, demo script | ~3 h |
| Add-on 3 | Tamper-evident audit log: hash chain on insert, migration, verify endpoint, "Log intact / Tampered" on the admin audit page | ~2 h |
| Add-on UI | `QuarantineButton`, `ChaosDrillButton`, `AiReviewCard`, advisories in `PreflightReport`, render `FixSuggestions` on the autopsy page | ~3 h |

### Mirudull — detection, Flight Recorder; owns add-on 4

| # | Task | Files | Est. |
|---|---|---|---|
| 1 | Runtime app logs: `docker logs` endpoint and SSE stream (use `logRedaction.redactLine`) | `src/services/runtimeLogService.js`, a new route file, `src/app.js` | ~3 h |
| 2 | Crash detection: exit code, OOM flag (`docker inspect`), restart loop, plus the HTTP check | `src/services/flightRecorder.js`, `scripts/monitor.sh` | ~3 h |
| 3 | Flight Recorder: build the autopsy (contract in section 3), save it to SQLite (new migration), autopsy list and detail APIs, commit diff, trigger rollback, call Anand's `alertService` | `src/services/flightRecorder.js`, `src/db.js`, a new route file | ~5 h |
| 4 | **Add-on 4, Failure Playbooks:** `diagnose(autopsy)` with the rules, stored on the autopsy | `src/services/failurePlaybooks.js`, `src/services/flightRecorder.js` | ~3 h |
| 5 | Honour the `drill` flag in the autopsy and alerts (for Chaos Drill) | `src/services/flightRecorder.js` | ~0.5 h |
| 6 | Agree the Quarantine change to `monitor.sh` with Vinoth (skip quarantined apps) | `scripts/monitor.sh` | ~0.5 h |
| 7 | VPS bug fixing with Vinoth | — | ~1 h |

Note for Mirudull: the live container is still named `<app>` and `active_container.txt` still holds that name, so crash detection needs no change. `<app>-candidate` exists only for a few seconds during a redeploy with `SAFE_ROLLOUT=1`; ignore it.

### Workload at a glance

| Person | Remaining | Notes |
|---|---|---|
| Vinoth | ~5 h | add-ons are built; left: merge and push, the Hour-9 integration, and the VPS test and release (~8 h if he also takes the end-to-end test and demo repo) |
| Anand | ~24 h | the most loaded; cut add-on 3 first |
| Mirudull | ~16 h | the Flight Recorder is the critical path |

### Hour-9 checkpoint (everyone)

A broken commit must already: crash → autopsy saved → auto-rollback → alert sent. If not, drop everything else and fix this.

---

## 5. Cut list (if behind)

Drop in this order: AI root cause → Status page → multi-version rollback list → Alert settings page (use one env webhook) → blue/green (keep stop-then-start, keep the rest).
**Never cut:** Flight Recorder, Guard (secret scan at minimum), runtime logs, auto-rollback + alert.

Out of scope for this sprint: per-app Docker networks, PID/disk limits, resource history charts, auto-generated Dockerfiles, non-GitHub repos.

---

## 6. Release process (tar → VPS)

1. Build and test locally.
2. Tar **excluding** `node_modules/`, `repos/`, `*.db`, `.env`, `.DS_Store`, `logs/`, `*.tar.gz`, `*.zip`. (Mac-built `bcrypt` / `better-sqlite3` will not run on Linux.)
3. Copy to the VPS, unpack, run `npm ci --omit=dev` **on the VPS**.
4. Keep the VPS `.env` and database; run `scripts/migrate-sqlite.js`.
5. `npm run build:frontend` (or ship `frontend/out` built locally), then `pm2 restart sentinel`.
6. Run `scripts/verify.sh` and `test/qa-smoke.sh`.
7. Keep the previous tar for rolling the platform itself back.

First real VPS release at **hour 12**, not 16.

---

## 7. Demo script (2 minutes)

1. Paste a GitHub link → watch live build and startup logs.
2. Pre-flight Guard report appears (one warning shown).
3. Open the live URL.
4. Push the broken commit → app crashes.
5. Alert arrives → open the autopsy page (reason, logs, commit diff).
6. Show the app already rolled back (instant, warm version); show the manual Roll Back button.

---

## 8. Definition of done

- [ ] Paste link → live HTTPS URL with live build logs
- [ ] Running-app logs visible in the dashboard
- [ ] Guard blocks a commit that contains a fake secret
- [ ] Broken commit → autopsy + auto-rollback + alert
- [ ] Manual rollback works and restores the chosen version
- [ ] Deployed on the VPS from the tar and the smoke test passes
- [ ] README matches reality; junk files removed

---

## 9. Stub files created for this plan

None of these are wired into the app yet. Each throws `Not implemented` (or renders nothing) and names its owner, phase and contract.

| File | Owner |
|---|---|
| `src/services/runtimeLogService.js` | Mirudull |
| `src/services/flightRecorder.js` | Mirudull |
| `src/services/preflightGuard.js` | Vinoth |
| `src/services/logRedaction.js` | Vinoth |
| `src/services/safeRollout.js` | Vinoth |
| `src/services/alertService.js` | Anand |
| `src/services/statusPageService.js` | Anand (stretch) |
| `frontend/components/autopsy/AutopsyTimeline.js` | Anand |
| `frontend/components/autopsy/LogsTab.js` | Anand |
| `frontend/components/versions/VersionList.js` | Anand |
| `frontend/components/preflight/PreflightReport.js` | Anand |
| `frontend/components/alerts/AlertSettings.js` | Anand |

### Add-on skeleton files (see [`ADDONS.md`](ADDONS.md))

Created as empty skeletons: they throw `not implemented` (or render nothing) and are not wired into the app. The CVE Gate scanner is the exception: it is already written on `feat/addon-cve-gate`.

| File | Add-on | Owner |
|---|---|---|
| `src/services/quarantineService.js`, `src/routes/quarantine.js`, `frontend/components/security/QuarantineButton.js` | 2 Quarantine | Vinoth, Anand |
| `src/services/auditChain.js`, `frontend/components/security/AuditIntegrity.js` | 3 Audit log | Anand |
| `src/services/failurePlaybooks.js`, `frontend/components/autopsy/FixSuggestions.js` | 4 Failure Playbooks | Mirudull, Anand |
| `src/services/envDriftScanner.js` | 5 Env Drift Check | Vinoth |
| `src/services/chaosService.js`, `src/routes/chaos.js`, `frontend/components/chaos/ChaosDrillButton.js` | 6 Chaos Drill | Vinoth, Anand |
| `src/services/aiReview.js`, `frontend/components/preflight/AiReviewCard.js` | 7 AI Review | Vinoth, Anand |

---

## 10. As built — Vinoth's part (branch `feat/vinoth-deploy-engine`)

Everything below is covered by `bash test/run-unit.sh` (9 suites, including real-container tests when Docker and `nginx:alpine` are present).

### Shipped

| Area | What changed | Switch |
|---|---|---|
| **Rollback bug fixes** | `pipeline.sh` never ran its rollback blocks (a failing step exited under `set -e` first). Rollback restarted the app without its env file, limits and non-root user. Per-deployment rollback ignored the chosen version. A failed state report (backend restarting) aborted the pipeline. | always on |
| **Build limits** (`build.sh`) | Timeout, free-disk guard, no `.git`/`node_modules` in snapshots, keep newest 5 snapshots and image tags (never the new, active or previous image). | `BUILD_*` vars |
| **Pre-flight Guard** | Scan between clone and build: leaked keys and a missing Dockerfile are blocking; committed `.env`, hard-coded credentials and risky Dockerfile patterns are warnings. Never logs the secret value. Fail-open. | `GUARD_MODE=off\|warn\|block` (default `warn`) |
| **Safe Rollout** | A redeploy first runs the new image as `<app>-candidate` on a spare port. If unhealthy the live app is untouched and the deploy fails (exit 20, state `FAILED_AT_VERIFY`, no rollback needed). | `SAFE_ROLLOUT=1` (default off) |
| **Log redaction** | Keys, tokens, JWTs, URL credentials and `password=` values are masked in the deployment log stream and logs endpoint. | always on |
| **Versions + rollback links** | Version list, signed 24h rollback links, Guard report endpoints. | — |

Defaults keep today's behaviour: `GUARD_MODE=warn` never stops a deploy and `SAFE_ROLLOUT` is off.

### API for Anand (frontend)

All authenticated routes accept the usual `Authorization: Bearer` or `x-api-key`.

| Route | Returns |
|---|---|
| `GET /apps/:repo/versions` | `[{ deployment_id, branch, commit_hash, deployed_at, image, image_available (true/false/null), active, previous }]`, newest first. There is no `warm` field. |
| `POST /apps/:repo/deployments/:id/rollback` | existing route; now restores exactly that version |
| `POST /apps/:repo/deployments/:id/rollback-token` | `{ token, expires_at, path }` |
| `GET /rollback-links/:token` (no auth) | `{ repo_name, target_deployment, commit_hash, deployed_at, expires_at, already_active, image_available }`; read-only |
| `POST /rollback-links/:token` (no auth) | starts the rollback; `{ deployment_id, target_deployment, message }` |
| `GET /apps/:repo/preflight/:deploymentId` | the Guard report, or 404 |
| `POST /apps/:repo/preflight` | dry-run on the current source; the same report shape |

The rollback link page (`/rollback/:token`) must show the GET result and only call POST when the user presses a button, because chat apps fetch links to build previews.

New deployment state: `FAILED_AT_PREFLIGHT` (Guard blocked it). Report shape: `{ passed, blocking[], warnings[], scanned_files, truncated, generated_at, mode }`, each finding `{ rule, file, line, message }`.
Guard output also appears in the deployment logs as `[GUARD] ...` lines (`would-block` in warn mode, `BLOCKING` in block mode).

### Hand-off notes

- **Mirudull:** container naming is unchanged. The live container is still named `<app>` and `active_container.txt` still holds that name, so crash detection needs no change. The candidate `<app>-candidate` exists only for a few seconds during a redeploy with `SAFE_ROLLOUT=1`; ignore it in monitoring. `alertService.sendCrashAlert` can mint the rollback link with `safeRollout.createRollbackToken(repo, deploymentId)`.
- **Anand:** `alertService` should embed `<BASE_URL>/rollback/<token>`. `logRedaction.redactLine` is available for any log text you send to the browser or to Slack.
- Reports live in `repos/<app>/preflight/<deploymentId>.json`, never in `deployments/` (a stray `.json` there crashes `deploymentService.listAll()`).

### Known limits

- Safe Rollout is "verify, then replace" (a few seconds of restart), not zero-downtime. The nginx switch is a stretch item (`safeRollout.switchBack` and friends are labelled stubs).
- A hostile Dockerfile `RUN` line still executes on the VPS Docker. Limits and the Guard reduce the damage; real isolation needs a separate builder.
- `BUILD_MEMORY` / `BUILD_CPU_QUOTA` only work with the classic builder (`DOCKER_BUILDKIT=0`).
- Rollback links are not single-use: they stay valid for 24h.
- Not verified locally: nginx and certbot steps (they need the VPS), and `SAFE_ROLLOUT` against a real app of yours.

### VPS rollout checklist

1. Keep the previous tar and run `scripts/backup.sh`.
2. Ship the tar (see section 6); defaults leave behaviour unchanged.
3. On the VPS: `bash test/run-unit.sh` (pull `nginx:alpine` first to enable the container tests).
4. Deploy a throwaway app on a throwaway subdomain; confirm the `[GUARD]` lines appear.
5. Set `SAFE_ROLLOUT=1` in the server `.env` and restart (it is server-wide, not per app; at worst a redeploy is rejected, it never replaces a working app with a broken one). Push a broken commit to the throwaway app and confirm the old version keeps serving.
6. Only then consider `GUARD_MODE=block` for real apps.
