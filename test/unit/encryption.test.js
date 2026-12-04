// Run: node test/unit/encryption.test.js
// Round 2 MVP item 4 (key fix): the master key survives a restart, old ENCRYPTION_KEY secrets still
// decrypt, and a broken key stops the start instead of silently making a new key. Temp folders only.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sntl-key-'));
delete process.env.ENCRYPTION_KEY;
delete process.env.ENCRYPTION_KEY_FILE;
process.env.DATA_PATH = path.join(TMP, 'data'); // does not exist yet: the service must create it

const enc = require('../../src/services/encryption');
const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const fresh = (env) => {
  delete process.env.ENCRYPTION_KEY;
  delete process.env.ENCRYPTION_KEY_FILE;
  Object.assign(process.env, env || {});
  enc._reset();
};

// The exact code that shipped before this fix, to prove old ciphertext still decrypts.
function oldEncrypt(text, envKey) {
  const KEY = envKey.slice(0, 32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(KEY, 'utf-8').slice(0, 32), iv);
  let out = cipher.update(text, 'utf-8', 'hex'); out += cipher.final('hex');
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${out}`;
}

t('no ENCRYPTION_KEY: a key file is created once, with mode 600', () => {
  fresh();
  const info = enc.keyInfo();
  const file = path.join(TMP, 'data', 'master.key');
  assert.strictEqual(info.source, 'file');
  assert.strictEqual(info.file, file);
  assert.strictEqual(info.created, true);
  assert.match(fs.readFileSync(file, 'utf8').trim(), /^[a-f0-9]{64}$/);
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
});

t('a secret saved before a restart still decrypts after it (the bug this fixes)', () => {
  fresh();
  const saved = enc.encrypt('DATABASE_URL=postgres://x');
  fresh(); // "restart": forget the key, load again
  assert.strictEqual(enc.keyInfo().created, false, 'second start reads the file, does not make a new key');
  assert.strictEqual(enc.decrypt(saved), 'DATABASE_URL=postgres://x');
});

t('ENCRYPTION_KEY_FILE puts the key file elsewhere', () => {
  const file = path.join(TMP, 'elsewhere', 'k.key');
  fresh({ ENCRYPTION_KEY_FILE: file });
  assert.strictEqual(enc.keyInfo().file, file);
  assert.ok(fs.existsSync(file));
  assert.strictEqual(enc.decrypt(enc.encrypt('hi')), 'hi');
});

t('ENCRYPTION_KEY set: secrets saved by the OLD code still decrypt', () => {
  const envKey = 'legacy-key-0123456789abcdef-0123456789';
  const old = oldEncrypt('ghp_oldtoken', envKey);
  fresh({ ENCRYPTION_KEY: envKey });
  assert.strictEqual(enc.keyInfo().source, 'env');
  assert.strictEqual(enc.decrypt(old), 'ghp_oldtoken');
});

t('ENCRYPTION_KEY shorter than 32 characters is refused with a clear message', () => {
  fresh({ ENCRYPTION_KEY: 'too-short' });
  assert.throws(() => enc.keyInfo(), /at least 32 characters/);
});

t('a malformed key file stops the start and is NOT replaced', () => {
  const file = path.join(TMP, 'bad', 'master.key');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'not-a-key\n');
  fresh({ ENCRYPTION_KEY_FILE: file });
  assert.throws(() => enc.encrypt('x'), /malformed/);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'not-a-key\n', 'file left untouched');
});

t('a different key cannot read the secret (GCM tag check)', () => {
  fresh({ ENCRYPTION_KEY_FILE: path.join(TMP, 'one.key') });
  const saved = enc.encrypt('secret');
  fresh({ ENCRYPTION_KEY_FILE: path.join(TMP, 'two.key') });
  assert.throws(() => enc.decrypt(saved));
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`  ok  ${name}`); } catch (err) { failed++; console.log(`  FAIL ${name}\n       ${err.message}`); }
}
fs.rmSync(TMP, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : `all ${tests.length} passed`);
process.exit(failed ? 1 : 0);
