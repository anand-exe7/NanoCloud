#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { runPreflight } = require('../src/services/preflightGuard');
const { scanDependencies, mergeIntoReport: mergeDependencies } = require('../src/services/dependencyScanner');
const { scanEnvDrift, readEnvFileNames, mergeIntoReport: mergeEnvDrift } = require('../src/services/envDriftScanner');
const { reviewDiff, mergeIntoReport: mergeAiReview } = require('../src/services/aiReview');

const [sourceDir, reportPath, mode = 'warn'] = process.argv.slice(2);

if (!sourceDir || !reportPath) {
  console.error('usage: preflight-cli.js <sourceDir> <reportPath> [warn|block]');
  process.exit(5);
}

async function main() {
  const report = runPreflight(sourceDir, { requireDockerfile: process.env.GUARD_REQUIRE_DOCKERFILE !== '0' });
  report.mode = mode;

  if (process.env.GUARD_CVE === '1') mergeDependencies(report, await scanDependencies(sourceDir));

  if (process.env.GUARD_ENV_DRIFT === '1') {
    mergeEnvDrift(report, scanEnvDrift(sourceDir, readEnvFileNames(process.env.GUARD_ENV_FILE || '')));
  }

  if (process.env.AI_REVIEW === '1') {
    if (report.blocking.length > 0) {
      mergeAiReview(report, { status: 'skipped', reason: 'the Pre-flight Guard found blocking issues; nothing was sent', generated_at: new Date().toISOString() });
    } else {
      mergeAiReview(report, await reviewDiff(sourceDir, { appDir: process.env.GUARD_APP_DIR, deploymentId: process.env.GUARD_DEPLOYMENT_ID }));
    }
  }

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  const fmt = (f) => `${f.file}${f.line ? `:${f.line}` : ''} [${f.rule}] ${f.message}`;
  const blockLabel = mode === 'block' ? 'BLOCKING' : 'would-block';
  for (const f of report.blocking) console.log(`[GUARD] ${blockLabel} ${fmt(f)}`);
  for (const f of report.warnings) console.log(`[GUARD] warning  ${fmt(f)}`);
  const deps = report.dependencies ? `; dependencies: ${report.dependencies.checked} checked, ${report.dependencies.vulnerable} vulnerable` : '';
  const drift = report.env_drift ? `; env drift: ${report.env_drift.missing.length} missing` : '';
  console.log(`[GUARD] scanned ${report.scanned_files} files: ${report.blocking.length} blocking, ${report.warnings.length} warnings${report.truncated ? ' (scan truncated)' : ''}${deps}${drift}`);

  if (report.ai_review) {
    const r = report.ai_review;
    const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').slice(0, 300);
    for (const f of r.findings || []) console.log(`[GUARD] ai-review ${f.severity} ${f.file}${f.line ? `:${f.line}` : ''} ${oneLine(f.issue)} -> ${oneLine(f.fix)}`);
    console.log(`[GUARD] ai review: ${r.status}${r.reason ? ` (${r.reason})` : ''}${r.status === 'ok' ? `: ${(r.findings || []).length} findings, ${r.files_reviewed} files, ${r.model}${r.cached ? ', cached' : ''}` : ''} (advisory)`);
  }

  return !report.passed && mode === 'block' ? 3 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`[GUARD] error: ${err.message}`);
    process.exit(5);
  },
);
