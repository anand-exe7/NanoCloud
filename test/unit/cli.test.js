// Run: node test/unit/cli.test.js
// Tests cli/bin/sentinel.js helpers and end-to-end CLI commands against a real Express app.
const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sntl-cli-'));
const REPOS = path.join(TMP, 'repos'); fs.mkdirSync(REPOS);
const DATA = path.join(TMP, 'data'); fs.mkdirSync(DATA);
const SCRIPTS = path.join(TMP, 'scripts'); fs.mkdirSync(SCRIPTS);
const CFG_DIR = path.join(TMP, 'cfg');
fs.writeFileSync(path.join(SCRIPTS, 'pipeline.sh'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });

Object.assign(process.env, {
  REPOS_BASE_PATH: REPOS,
  DATA_PATH: DATA,
  SCRIPTS_PATH: SCRIPTS,
  GITHUB_WEBHOOK_SECRET: 'x',
  SENTINEL_API_KEY: 'test-key-aaaaaaaaaaaaaaaa',
  API_RATE_LIMIT_MAX: '100000',
});

const { parseArgs, parseRepoTarget } = require('../../cli/bin/sentinel');
const appConfigService = require('../../src/services/appConfigService');
const flightRecorder = require('../../src/services/flightRecorder');
const db = require('../../src/db');
const app = require('../../src/app');

const CLI = path.resolve(__dirname, '../../cli/bin/sentinel.js');
let base; let server; let failed = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

function runCli(args, extraEnv = {}) {
  return new Promise((resolve) => {
    cp.execFile(process.execPath, [CLI, ...args], {
      encoding: 'utf8',
      env: { ...process.env, SENTINEL_CONFIG_DIR: CFG_DIR, SENTINEL_API_KEY: '', ...extraEnv },
      timeout: 10000,
    }, (err, stdout, stderr) => {
      resolve({ status: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

t('parseArgs handles positional args, --flag val, --flag=val, -f, and booleans', () => {
  const { pos, flags } = parseArgs(['deploy', 'https://github.com/a/b', '--branch', 'v2', '--port=4000', '--public', '-f']);
  assert.deepStrictEqual(pos, ['deploy', 'https://github.com/a/b']);
  assert.deepStrictEqual(flags, { branch: 'v2', port: '4000', public: true, follow: true });
});

t('parseRepoTarget derives repo name from GitHub URLs and leaves plain names intact', () => {
  assert.deepStrictEqual(
    parseRepoTarget('https://github.com/Mirudull-D/jubilant-memory'),
    { isUrl: true, repoUrl: 'https://github.com/Mirudull-D/jubilant-memory.git', repoName: 'jubilant-memory' },
  );
  assert.deepStrictEqual(
    parseRepoTarget('Bruh'),
    { isUrl: false, repoUrl: null, repoName: 'Bruh' },
  );
});

t('CLI --help prints usage and exits 0', async () => {
  const r = await runCli(['--help']);
  assert.strictEqual(r.status, 0);
  assert.ok(r.stdout.includes('sentinel up') && r.stdout.includes('sentinel deploy'));
});

t('CLI signup, status, apps, env set/list/del, autopsies, and deploy --no-wait work end-to-end', async () => {
  const su = await runCli(['signup', base, '--username', 'founder', '--email', 'f@example.test', '--password', 'password123']);
  assert.strictEqual(su.status, 0, su.stderr);
  assert.ok(su.stdout.includes('Signed up as founder'));

  const st = await runCli(['status']);
  assert.strictEqual(st.status, 0, st.stderr);
  assert.ok(st.stdout.includes('healthy (200)') && st.stdout.includes('founder'));

  appConfigService.createAppConfig('demo', 'https://github.com/x/demo', 1);
  flightRecorder.saveAutopsy({ repo_name: 'demo', reason: 'oom', exit_code: 137, oom_killed: true, rollback_status: 'success' });

  const apps = await runCli(['apps']);
  assert.strictEqual(apps.status, 0, apps.stderr);
  assert.ok(apps.stdout.includes('demo'));

  assert.strictEqual((await runCli(['env', 'demo', 'set', 'DB_URL=postgres://x'])).status, 0);
  const envList = await runCli(['env', 'demo', 'list']);
  assert.strictEqual(envList.status, 0);
  assert.ok(envList.stdout.includes('DB_URL='));
  assert.strictEqual((await runCli(['env', 'demo', 'del', 'DB_URL'])).status, 0);

  const auts = await runCli(['autopsies', 'demo']);
  assert.strictEqual(auts.status, 0, auts.stderr);
  assert.ok(auts.stdout.includes('oom') && auts.stdout.includes('exit=137'));

  const dep = await runCli(['deploy', 'demo', '--branch', 'main', '--no-wait']);
  assert.strictEqual(dep.status, 0, dep.stderr);
  assert.ok(dep.stdout.includes('Deployment: deploy-demo-'));
});

(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}\n     ${e.message}`); }
  }
  server.close();
  db.close();
  try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5 }); } catch {}
  if (failed) { console.error(`${failed} test(s) failed`); process.exit(1); }
  console.log('all cli tests passed');
  process.exit(0);
})();
