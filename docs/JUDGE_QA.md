# Sentinel — Judge Q&A and Full Script

Rules for this document: every number below was measured on this repo, and every limit is stated plainly.
Where a claim is about someone else's product, it is marked **[verify]** — check their current page before you say it aloud.

---

## 1. The 30-second answer (memorize this)

> "Sentinel is a deployment platform small enough to run on the cheapest VPS you can rent, or on a spare laptop.
> The whole control plane is **about 8,000 lines of Node.js and shell, 10 npm dependencies, and about 41 MB of RAM when idle**.
> There is no database server, no queue, no cluster. Paste a GitHub link and you get a build, a live URL, live logs, health checks and automatic rollback.
> It is for the student team or small developer team that is too big to `ssh` and `docker run` by hand, but far too small for Kubernetes, and doesn't want a per-seat bill."

## 2. Proof of "small" — measured, not claimed

| What | Measured value | How to reproduce |
|---|---|---|
| Idle memory of the control plane | **~41 MB RSS, 0.0% CPU** (macOS, Node 26) | `ps -o rss,%cpu -p $(lsof -tiTCP:3000 -sTCP:LISTEN)` |
| Backend code | **8,097 lines** (JS + shell: `src`, `scripts`, `server.js`) | `find src scripts server.js \( -name '*.js' -o -name '*.sh' \) \| xargs wc -l` |
| Direct npm dependencies | **10** (express, helmet, cors, better-sqlite3, bcrypt, jsonwebtoken, …) | `package.json` |
| Installed `node_modules` | **54 MB**, 133 packages | `du -sh node_modules` |
| Moving parts | **2 PM2 processes** (API + a bash monitor supervisor) | `ecosystem.config.js` |
| Frontend runtime | **None**: static export served by the same Node process | `frontend/out`, `src/app.js` |
| Each deployed app's cap | **512 MB RAM, 1 CPU, non-root, all Linux capabilities dropped** by default | `scripts/common.sh` |
| Tests | **25** test files, all passing, including real-Docker end-to-end | `bash test/run-unit.sh` |

Honest footnotes (say these before a judge finds them):
- 41 MB is the control plane only, measured on a Mac at idle. It will be higher during a build and on Linux. **Docker itself and the apps you deploy are the real memory cost**, not Sentinel.
- "No database" in the README is loose wording. We use **SQLite (one file, `better-sqlite3`)**. The accurate claim is *no database server*.

## 3. Why this exists (the real argument, no hype)

There is a gap between three options:

| Option | Where it hurts a student or small team |
|---|---|
| `ssh` + `docker run` by hand | No rollback, no health checks, no logs history. When it breaks at 2 a.m. nobody knows why. |
| Hosted platforms (Vercel, Render, Fly) | Per-seat or per-service pricing, free tiers have limits **[verify current terms]**, and your code and env vars live on their servers. |
| Kubernetes | Built for fleets. Needs a cluster, YAML, and someone who understands it. A 3-person team would spend more time operating it than building. |

Sentinel sits in the gap: **a platform's safety net, on one machine you already own, that one person can read end to end.**

It is **not** better than those tools in general. It is better for one situation: *small team, one server, wants safety without cost or complexity.*

---

## 4. Questions and answers

### A. The "why should I care" questions

**Q1. Why would a student team use this instead of just Vercel or Render?**
A. Three concrete reasons. (1) **No bill that grows with people or services**: you pay for the VPS you already have. (2) **It runs anything with a Dockerfile**, including a backend plus database, not only frontends. (3) **It teaches the real thing**: the pipeline is 17 readable shell scripts, so a student can open `deploy.sh` and see exactly what a deploy is. On a hosted platform that is a black box.
Honest counter: if you only deploy a static site or a Next.js app, Vercel is easier. We don't claim otherwise.

**Q2. Why not Kubernetes?**
A. Kubernetes solves running many services across many machines. A small team has one machine. For them it adds a cluster to maintain, YAML to learn and memory overhead for the cluster itself, in exchange for scale they don't have. Sentinel's whole control plane idles at ~41 MB. We are deliberately **single-node**, and we say so.

**Q3. Why not Coolify or Dokku? They're self-hosted too.**
A. They are good tools and we are not claiming to replace them. The difference is focus. They are built to **deploy**. We built the **failure lifecycle** as the core: block bad code before the build, only replace the live app after the new one proves healthy, and write an autopsy if it crashes. Also, they are larger products; ours is small enough to audit in an afternoon. **[verify their current resource requirements before quoting any number]**

**Q4. Who is the exact user?**
A. A solo developer, student team, hackathon team, or small startup with one VPS (or a spare machine) and a GitHub repo. Someone who ships to real users but has no DevOps person.

**Q5. What does it cost to run?**
A. Sentinel is free software. The cost is the machine. Our control plane is light enough to sit next to your apps on the cheapest VPS tier, but the VPS must also run Docker and your apps, so size the machine for those. We have not benchmarked a specific VPS plan, so we won't quote one.

### B. The "does it actually work" questions

**Q6. What happens when a deploy is broken?**
A. Two layers. Before the build, the **Pre-flight Guard** scans for leaked secrets and risky Dockerfile patterns, and can block. At rollout, **Safe Rollout** starts the new version on a spare port and only replaces the live one if it passes health checks. If it fails, the old version never stopped serving. This is tested with a real-Docker end-to-end test (`deploy_e2e.test.sh`, scenario S2: a broken candidate exits 20 and v1 is still serving).

**Q7. What happens when the app crashes after it's live?**
A. The monitor checks health every 60 seconds and rolls back automatically after a configurable number of failures (default 5), with a cap of 3 rollbacks. The **Flight Recorder** saves an autopsy: reason, exit code, whether it was out-of-memory, last logs, CPU and memory before the crash. **Failure Playbooks** turn that into plain-English next steps.
Honest limit: detection is polling-based, so there can be a delay of up to the check interval. It is not instant.

**Q8. How do you know recovery works and isn't just a claim?**
A. **Chaos Drill**: it kills a real container and measures how long until it's back. Two end-to-end tests cover it (`chaos_e2e.test.js`): one where the platform recovers the app, one where nothing does and Sentinel restores it and reports `not_recovered`.

**Q9. Is it tested?**
A. Yes: 25 test files, run with `bash test/run-unit.sh`, all passing on the merged `main` work. They include real Docker tests for deploy, rollback, quarantine and chaos. Docker suites skip themselves when Docker is missing, so on a machine without Docker those are skipped, not passed. There is also a documented 100-test security audit (`SECURITY_AUDIT.md`).

**Q10. What if one of your safety checks itself breaks?**
A. The add-on checks **fail open**: an error in a check logs a warning and does not fail your deploy. We chose that on purpose, because a safety tool that blocks you when *it* is broken is worse than none. The trade-off is that a broken check means no protection until you notice the warning.

### C. The "limits and honesty" questions (judges respect these)

**Q11. What can't it do?**
A. Plainly:
- **Single server only.** No multi-node, no autoscaling.
- **Rollback goes to the previous image**, not an arbitrary deep history of versions.
- **Safe Rollout is verify-then-replace**, not a true zero-downtime nginx traffic switch. There is a short replace window.
- **CVE Gate finds known vulnerabilities only** (via the public osv.dev database), not brand-new malicious packages. It needs internet access and sends only package names and versions.
- **Docker apps only**, and GitHub as the source.

**Q12. Is it secure for a team?**
A. The basics are done and audited: HMAC-verified webhooks, JWT auth, rate limiting, input validation, AES-256-GCM encrypted environment variables, non-root containers with capabilities dropped. Access control is **roles you can explain in one line each**: an **Owner** runs everything, a **Developer** deploys and edits settings on the apps they create or are given, a **Viewer** can only look and never sees variable values. Every route is listed in **one access table**; a route that is not listed is refused, and a test fails if one is missing. Role changes and removals take effect immediately, even for people who are signed in, and denied attempts are written to the audit log.
Honest limits: three roles only (Admin is folded into Owner), access is per person (no team grants yet), and invites are links you copy yourself because there is no email.

**Q13. Can I host other people's untrusted code on it?**
A. No, we don't recommend it. Roles control who can use the **platform**, but containers still share the host kernel and a Docker network. It is built for a team that trusts its own members. We do have **Quarantine** for the case where one of *your* apps is compromised: freeze it, cut its network, save evidence.

**Q14. What does the AI part do, and does it work?**
A. Optional and off by default: Claude can review the code diff before deploy and suggest a root cause from an autopsy. The pieces are unit-tested with mocked responses. **The backend path has not been run against the live Claude API yet**, so we describe it as implemented but not live-verified.

**Q15. You say "no database" but I see SQLite.**
A. Correct. The accurate statement is *no database server to install or run*. State lives in one SQLite file plus plain JSON and text files. The README wording is looser than it should be.

### D. The "convince me it's real" questions

**Q16. How big is it and could I actually read it?**
A. About 8,000 lines of backend code and 10 direct dependencies. A developer can read the deploy path (`pipeline.sh` → `build.sh` → `deploy.sh` → `verify.sh` → `rollback.sh`) in an afternoon. That auditability is a feature for a small team that needs to trust what runs on its server.

**Q17. What did you build versus reuse?**
A. We reused proven parts: Express, Docker, nginx, PM2, SQLite, OSV for CVE data. What we built is the orchestration and the safety layer: pipeline, Pre-flight Guard, Safe Rollout, Flight Recorder, Failure Playbooks, Quarantine, Chaos Drill, log redaction and the dashboard.

**Q18. What was the hardest bug?**
A. Four existing rollback bugs found during testing: the pipeline's rollback never actually ran; a rolled-back container lost its env vars, memory limits and non-root user; per-deployment rollback restored the wrong version; and an unreachable backend killed the pipeline. All four are fixed and covered by tests. (Source: `docs/PLAN.md`.)

**Q19. What would you build next?**
A. In order: a real zero-downtime nginx switch; per-user app ownership so it is safe for larger teams; live verification of the AI path; deeper version history for rollback.

**Q20. If this is so small, why should anyone trust it with production?**
A. Don't trust the word "small", trust the evidence: it is short enough to read, 25 test suites including real-Docker end-to-end runs pass, there is a written security audit with its gaps listed, and every risky feature fails open instead of taking your app down. For a small trusted team on one server, that is a reasonable bar. For a regulated or multi-tenant environment, it is not, and we say so.

---

## 5. Things NOT to say (they will not survive a follow-up)

- "Zero downtime" — it is verify-then-replace, not a traffic switch.
- "No database" — say "no database server".
- "Better than Kubernetes / Vercel" — say "better *for a small team on one server*".
- "Production-ready for any workload" — say "for a trusted small team".
- "Uses X MB on a VPS" — you measured a Mac at idle. Say that, or measure on the VPS first.
- Any competitor price or RAM number without checking their page that day.

## 6. If you only get 3 minutes — demo order

1. Show `ps` with the ~41 MB process and `wc -l` for the line count (30 s): *this is the whole control plane.*
2. Paste a GitHub link, show the live URL and streaming logs (45 s).
3. Push a fake secret: Pre-flight Guard blocks it (`FAILED_AT_PREFLIGHT`) (30 s).
4. Push a broken build: the old version keeps serving (30 s).
5. Run Chaos Drill, then open the autopsy and playbook with the rollback link (45 s).

Closing line: **"Sentinel: the safety net of a platform team, in a program small enough to read."**
