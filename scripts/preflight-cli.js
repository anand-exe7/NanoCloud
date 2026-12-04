#!/usr/bin/env node
// Pre-flight Guard CLI, called by scripts/preflight.sh.
// Usage: node preflight-cli.js <sourceDir> <reportPath> [warn|block]
// Exit codes: 0 = continue (clean, or findings in warn mode)
//             3 = blocking findings and mode is "block"
//             5 = the guard itself failed (pipeline.sh treats this as fail-open)
// Prints one line per finding; preflight.sh turns each into a timestamped pipeline log line.
// Optional checks (all off by default):
//   GUARD_CVE=1        add-on 1: check dependencies against OSV
//   GUARD_ENV_DRIFT=1  add-on 5: warn about environment variables the code needs but the app lacks
//                      (names are read from the file named by GUARD_ENV_FILE; values are never read)

const fs = require('fs');
const path = require('path');
const { runPreflight } = require('../src/services/preflightGuard');
const { scanDependencies, mergeIntoReport: mergeDependencies } = require('../src/services/dependencyScanner');
const { scanEnvDrift, readEnvFileNames, mergeIntoReport: mergeEnvDrift } = require('../src/services/envDriftScanner');

const [sourceDir, reportPath, mode = 'warn'] = process.argv.slice(2);

if (!sourceDir || !reportPath) {
  console.error('usage: preflight-cli.js <sourceDir> <reportPath> [warn|block]');
  process.exit(5);
}

async function main() {
  const report = runPreflight(sourceDir, { requireDockerfile: process.env.GUARD_REQUIRE_DOCKERFILE !== '0' });
  report.mode = mode;

  // Add-on 1, Dependency CVE Gate. Never throws; an unreachable OSV only adds a warning.
  if (process.env.GUARD_CVE === '1') mergeDependencies(report, await scanDependencies(sourceDir));

  // Add-on 5, Env Drift Check. Advisory: warnings only, never blocking. Never throws.
  if (process.env.GUARD_ENV_DRIFT === '1') {
    mergeEnvDrift(report, scanEnvDrift(sourceDir, readEnvFileNames(process.env.GUARD_ENV_FILE || '')));
  }

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  const fmt = (f) => `${f.file}${f.line ? `:${f.line}` : ''} [${f.rule}] ${f.message}`;
  // In warn mode nothing is stopped, so do not say "BLOCKING".
  const blockLabel = mode === 'block' ? 'BLOCKING' : 'would-block';
  for (const f of report.blocking) console.log(`[GUARD] ${blockLabel} ${fmt(f)}`);
  for (const f of report.warnings) console.log(`[GUARD] warning  ${fmt(f)}`);
  const deps = report.dependencies ? `; dependencies: ${report.dependencies.checked} checked, ${report.dependencies.vulnerable} vulnerable` : '';
  const drift = report.env_drift ? `; env drift: ${report.env_drift.missing.length} missing` : '';
  console.log(`[GUARD] scanned ${report.scanned_files} files: ${report.blocking.length} blocking, ${report.warnings.length} warnings${report.truncated ? ' (scan truncated)' : ''}${deps}${drift}`);

  return !report.passed && mode === 'block' ? 3 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`[GUARD] error: ${err.message}`);
    process.exit(5);
  },
);
