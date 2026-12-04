#!/bin/bash
# Runs every unit/flow test. Docker-based suites skip themselves when Docker or nginx:alpine is missing.
# Run: bash test/run-unit.sh
cd "$(dirname "$0")/.." || exit 1
FAILED=()
run() { echo "=== $* ==="; "$@" || FAILED+=("$*"); }

run node test/unit/logRedaction.test.js
run node test/unit/preflightGuard.test.js
run node test/unit/safeRollout.test.js
run node test/unit/versions_api.test.js
run node test/unit/flightRecorder.test.js
run node test/unit/failurePlaybooks.test.js
run bash test/unit/run_opts.test.sh
run bash test/unit/pipeline_flow.test.sh
run bash test/unit/preflight_stage.test.sh
run bash test/unit/build.test.sh
run bash test/unit/deploy_e2e.test.sh

echo
if [ "${#FAILED[@]}" -eq 0 ]; then echo "ALL SUITES PASSED"; exit 0; fi
echo "FAILED SUITES:"; printf '  %s\n' "${FAILED[@]}"; exit 1
