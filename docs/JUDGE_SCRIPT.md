# Sentinel — Judge Pitch Script (opening ~90 seconds)

Flow: **1. Who it is for → 2. What we are doing → 3. Our USP → 4. Why the USP matters.**
Spoken text is in quotes. Stage notes are in *italics*. Keep each block under ~25 seconds.

---

## 1. Who is the main target (≈15 s)

> "Our target user is the **solo developer, student team, or small startup that runs apps on its own VPS**. They are not big enough for Kubernetes or a platform team, but they still ship code to real users. Today they either pay per-seat for Vercel or Render, or they SSH into a server and run `docker run` by hand, and when something breaks at 2 a.m. there is nobody to catch it."

*Pause. Optionally show a bare terminal with `docker run` to make the pain visible.*

## 2. What we are doing (≈20 s)

> "**Sentinel is a self-hosted mini-cloud.** Paste a GitHub link and Sentinel clones it, builds it in a Docker box, gives it a live URL with HTTPS, streams the logs live, watches it, and rolls it back automatically if it fails. No database, no queue, no Kubernetes: just Node.js, shell scripts and Docker, on your own machine, with no per-seat pricing."

*Show: paste a repo link, then the live deployment log streaming and the live URL.*

## 3. Our USP (≈25 s)

> "Every platform can deploy. Most show you a red status and raw logs when it fails. **Sentinel's USP is that it covers the whole failure lifecycle**, in three steps:
>
> 1. **Before the build, it blocks bad code.** The Pre-flight Guard finds leaked secrets, risky Dockerfiles, vulnerable dependencies (CVE Gate) and missing environment variables (Env Drift).
> 2. **During the rollout, it can't take you down.** Safe Rollout starts the new version on a spare port and replaces the live one only if it passes health checks. If not, the old version keeps serving.
> 3. **After a crash, it explains and recovers.** The Flight Recorder writes an *autopsy* (reason, exit code, out-of-memory flag, last logs, CPU and memory before the crash, plus the changes since the last good commit), rolls back, and sends an alert with a one-click rollback link. Failure Playbooks turn that autopsy into plain-English next steps."

*Show: the Guard blocking a deploy with a leaked secret, then a crash that produces an autopsy page.*

Bonus lines if asked:
- **Chaos Drill:** "We don't just claim recovery works, we kill a real container and measure how long it takes to come back."
- **Quarantine:** "If an app is compromised, we freeze it, cut its network and save the evidence first, instead of deleting the proof."

## 4. Why the USP is important (≈25 s)

> "Because **the expensive moment is not the deploy, it's the failure.** Three reasons:
>
> - **Prevention is cheapest.** A leaked key or a known-vulnerable package caught before the build costs minutes. Caught in production, it costs a breach.
> - **Downtime hurts small teams most.** They have no on-call engineer, so recovery has to be automatic and a broken release must never replace a working one.
> - **Raw logs don't help a non-expert at 2 a.m.** An autopsy that says *what* died, *why*, and *what changed* turns a debugging session into a one-click decision.
>
> Vercel, Render and Fly show you a red status. **Sentinel blocks it, survives it, and explains it, on infrastructure you own.**"

---

## Closing line (≈5 s)

> "Sentinel: **ship to your own server with the safety net of a platform team.**"

---

## Likely judge questions (short answers)

> Full 20-question set with measured numbers and honest limits: [`JUDGE_QA.md`](JUDGE_QA.md).

| Question | Answer |
|---|---|
| How is this different from Coolify or Dokku? | They deploy. We add pre-deploy blocking, verify-before-replace rollout, and crash autopsies as the core, not as extras. |
| Why not just use Vercel or Render? | Per-seat cost, data leaves your machine, and they show the failure but don't explain or contain it. |
| Is it safe if a check breaks? | Every add-on is off by default and **fails open**: a problem in a check never fails your deploy. |
| What are the limits? | CVE Gate finds known vulnerabilities only, not brand-new malicious packages. It needs internet to reach osv.dev and sends only package names and versions. Safe Rollout is verify-then-replace, not full zero-downtime nginx switching. |
| Is it tested? | Yes: 25 unit, flow and real-Docker end-to-end suites (`bash test/run-unit.sh`) pass, covering the Guard, Safe Rollout, Flight Recorder, Quarantine and Chaos Drill. |
| What does the AI do? | Optional: Claude reviews the code diff before deploy and suggests a root cause from the autopsy. Both are behind switches (`AI_REVIEW=1`) and the backend part has not been run against the live Claude API yet. |

## Demo order (if you get 3 minutes)

1. Paste a GitHub link, then the live URL and live logs.
2. Push a commit with a fake leaked secret, and the Guard blocks it (`FAILED_AT_PREFLIGHT`).
3. Deploy a broken build, and the old version keeps serving (Safe Rollout).
4. Kill the container with Chaos Drill, and show the autopsy and playbook with the rollback link.
