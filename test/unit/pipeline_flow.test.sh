#!/bin/bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
FAIL=0

mkdir -p "$TMP/bin" "$TMP/repos/app"
printf '#!/bin/bash\nexit 0\n' > "$TMP/bin/docker"
printf '#!/bin/bash\nshift\nexec "$@"\n' > "$TMP/bin/timeout"
chmod +x "$TMP/bin/docker" "$TMP/bin/timeout"

setup_scripts() {
  rm -rf "$TMP/scripts"; cp -R "$ROOT/scripts" "$TMP/scripts"
  for s in clone_pull build deploy verify rollback nginx-config provision-ssl deploy-sentinel preflight; do
    cat > "$TMP/scripts/$s.sh" <<EOF
#!/bin/bash
echo "$s \$*" >> "\$STUB_LOG"
# STUB_RC_<name>=<code> makes this stage exit with that code
var="STUB_RC_${s//-/_}"
exit "\${!var:-0}"
EOF
    chmod +x "$TMP/scripts/$s.sh"
  done
}

run_pipeline() {
  setup_scripts
  export STUB_LOG="$TMP/calls.log"; : > "$STUB_LOG"
  rm -f "$TMP/repos/app/.deploy.lock"
  (cd "$TMP/scripts" && env BASE_DOMAIN=example.test "$@" PATH="$TMP/bin:$PATH" REPOS_DIR="$TMP/repos" \
     BACKEND_URL=http://127.0.0.1:9 SENTINEL_API_KEY=k \
     bash ./pipeline.sh app dep-1 https://github.com/x/app abc 8080 3000 /health "" main >/dev/null 2>&1)
  RC=$?
  CALLS="$(awk '{print $1}' "$STUB_LOG" | tr '\n' ' ')"
}
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$3]"; echo "  actual:   [$2]"; FAIL=1; fi; }
has() { case " $CALLS " in *" $1 "*) return 0;; *) return 1;; esac; }

run_pipeline X=1
check "A: success exits 0" "$RC" "0"
has rollback && { echo "FAIL A: rollback must not run on success"; FAIL=1; } || echo "ok   A: no rollback on success"

run_pipeline STUB_RC_verify=1
check "B: verify failure exits 1" "$RC" "1"
has rollback && echo "ok   B: rollback runs after verify failure" || { echo "FAIL B: rollback did NOT run after verify failure (calls: $CALLS)"; FAIL=1; }
has nginx-config && { echo "FAIL B: nginx must not be configured after failed verify"; FAIL=1; } || echo "ok   B: nginx not configured after failed verify"

run_pipeline STUB_RC_deploy=1
check "C: deploy failure exits 1" "$RC" "1"
has rollback && echo "ok   C: rollback runs after deploy failure" || { echo "FAIL C: rollback did NOT run after deploy failure (calls: $CALLS)"; FAIL=1; }

run_pipeline STUB_RC_build=1
check "D: build failure exits 1" "$RC" "1"
has rollback && { echo "FAIL D: rollback must not run when only the build failed"; FAIL=1; } || echo "ok   D: no rollback after build failure"
has deploy && { echo "FAIL D: deploy must not run after failed build"; FAIL=1; } || echo "ok   D: deploy skipped after build failure"

run_pipeline STUB_RC_verify=1 STUB_RC_rollback=1
check "E: failed rollback still exits 1" "$RC" "1"

run_pipeline STUB_RC_preflight=3
check "F: guard block exits 1" "$RC" "1"
has build && { echo "FAIL F: build must not run after a guard block"; FAIL=1; } || echo "ok   F: build skipped after guard block"
has rollback && { echo "FAIL F: rollback must not run after a guard block"; FAIL=1; } || echo "ok   F: no rollback after guard block"

run_pipeline STUB_RC_preflight=5
check "G: guard error (5) does not fail the deploy" "$RC" "0"
has deploy && echo "ok   G: deploy ran despite guard error" || { echo "FAIL G: deploy did not run"; FAIL=1; }
run_pipeline STUB_RC_preflight=127
check "G: guard missing (127) does not fail the deploy" "$RC" "0"

run_pipeline STUB_RC_deploy=20
check "I: rejected candidate exits 1" "$RC" "1"
has rollback && { echo "FAIL I: rollback must not run when the live version was never replaced"; FAIL=1; } || echo "ok   I: no rollback when candidate rejected"
has verify && { echo "FAIL I: verify must not run after rejection"; FAIL=1; } || echo "ok   I: verify skipped after rejection"
has nginx-config && { echo "FAIL I: nginx must not be touched after rejection"; FAIL=1; } || echo "ok   I: nginx untouched after rejection"

run_pipeline STUB_RC_deploy=21
check "J: canary start exits 0 (the deployment is in progress, not failed)" "$RC" "0"
has rollback && { echo "FAIL J: rollback must not run when a canary started"; FAIL=1; } || echo "ok   J: no rollback when a canary started"
has verify && { echo "FAIL J: verify of the stable port must not run"; FAIL=1; } || echo "ok   J: verify skipped when a canary started"
has nginx-config && { echo "FAIL J: nginx must not be regenerated while a canary is running"; FAIL=1; } || echo "ok   J: nginx untouched when a canary started"

run_pipeline X=1
check "H: stage order" "$CALLS" "clone_pull preflight build deploy verify nginx-config "

run_pipeline ROUTING_MODE=tunnel
check "K: tunnel mode succeeds" "$RC" "0"
check "K: tunnel mode runs no nginx and no certificate step" "$CALLS" "clone_pull preflight build deploy verify "
run_pipeline BASE_DOMAIN=
check "K: no base domain succeeds" "$RC" "0"
check "K: no base domain runs no nginx and no certificate step" "$CALLS" "clone_pull preflight build deploy verify "
run_pipeline SOURCE_SUBDIR=../../etc
check "K: a path-like SOURCE_SUBDIR is refused before any stage" "$CALLS" ""

[ "$FAIL" = 0 ] && echo "all pipeline_flow tests passed" || { echo "pipeline_flow tests FAILED"; exit 1; }
