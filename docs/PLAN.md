# Sentinel Mini-Cloud — 16-Hour Delivery Plan

> Current status and the seven add-on specs live in [`PROJECT_UPDATE.md`](PROJECT_UPDATE.md).

Team: **Vinoth**, **Mirudull**, **Anand** (all full-stack).
Budget: **16 hours × 3 people ≈ 48 person-hours.**
Workflow: build and test locally → tar → unpack on the VPS → `npm ci` → PM2 restart.

Spec being met: *"A self-hosted platform that builds, runs, isolates, monitors and auto-rolls back user repositories. Paste a GitHub link → build in an isolated box → live URL → live startup logs → detect a crash → alert → one-click rollback."*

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

### USP 3 — Safe Rollout (zero downtime, instant rollback) — owner: Vinoth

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

## 4. Per-person plan

> **Anand starts on the frontend** and builds against mock data so he is never blocked by the backend. After hour 6 he moves to backend work (alerts, tests, release).

### Anand — frontend first, then alerts / tests / release

| Hours | Work | Output |
|---|---|---|
| 0–1 | Phase 0 with the team | Contracts frozen; one UI chosen |
| 1–3 | **Frontend foundation:** stop relying on `dashboard/`; add the `src/app.js` routes for new pages; add mock data helpers in `frontend/lib/`; tidy shared UI parts | New page shells render with mocks |
| 3–6 | **Frontend USP pages:** Autopsy detail + timeline, app Logs tab, Versions/rollback list, Preflight report panel, Alert settings page (all on mock data) | Demo-able UI |
| 6–9 | **Backend:** `alertService` (Slack/Discord webhook, crash + rolled-back event, autopsy link); alert settings API; document `ALERT_WEBHOOK_URL` in `.env.example` | Alerts fire |
| 9–12 | Swap mocks for the real API; test script: deploy → break → auto-rollback → alert; demo repo with a "break it" commit | Test passes end to end |
| 12–14 | README rewrite (fix "no database / single-user" claims), release tar script, demo script | Docs + release script |
| 14–16 | Freeze, final deploy, rehearse demo twice | Done |

### Vinoth — deploy engine, Guard, Safe Rollout

| Hours | Work |
|---|---|
| 1–5 | Build limits in `build.sh` (timeout, memory, CPU, no host Docker socket, cleanup); `preflightGuard` (secret scan + Dockerfile rules); hook it before the build step in `pipeline.sh`; `logRedaction` |
| 5–9 | `safeRollout`: start new container on a spare port → verify → switch nginx upstream → keep old warm; fix per-deployment rollback; `GET /apps/:repo/versions`; signed rollback token |
| 9–12 | Integration with Mirudull's crash flow; protect rollback images from the 24h prune; cap tar growth in `build.sh` |
| 12–14 | **First VPS release**; fix Linux/nginx/Docker issues |
| 14–16 | Freeze, final deploy, rehearse |

### Mirudull — detection and Flight Recorder

| Hours | Work |
|---|---|
| 1–5 | `runtimeLogService` (`docker logs` endpoint + SSE); crash detection in `monitor.sh`/service: exit code, OOM flag (`docker inspect`), restart loop, HTTP check |
| 5–9 | `flightRecorder`: capture autopsy, store in SQLite (new migration), `GET autopsies` APIs |
| 9–12 | Commit diff (bad vs good), trigger auto-rollback, call Anand's alert service, redaction of log tail |
| 12–14 | VPS bug fixing with Vinoth |
| 14–16 | Freeze, rehearse |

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
