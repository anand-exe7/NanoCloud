// AES-256-GCM encryption for stored secrets (environment variables, GitHub tokens).
//
// The master key must be the SAME on every start, or secrets saved earlier can no longer be read.
// Where the key comes from, in order:
//
//   1. ENCRYPTION_KEY (env)      kept exactly as before (its first 32 characters) so secrets that
//                                were saved with it stay readable. Must be at least 32 characters.
//   2. a key file                ENCRYPTION_KEY_FILE, or <DATA_PATH>/master.key by default.
//                                Created once (32 random bytes, hex, mode 600) and read on every start.
//
// Never generated at random per start (the old behaviour lost every secret on restart). If the key file
// exists but is unreadable or malformed, this refuses to start instead of silently making a new key.
// Losing the key file means losing the secrets: back it up, and keep it out of git and release tars.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;

let cached = null; // { key: Buffer, source: 'env' | 'file', file?: string, created?: boolean }

function keyFilePath() {
  if (process.env.ENCRYPTION_KEY_FILE) return path.resolve(process.env.ENCRYPTION_KEY_FILE);
  const dataDir = process.env.DATA_PATH || path.join(__dirname, '..', '..', 'data');
  return path.join(dataDir, 'master.key');
}

function parseKeyFile(file, text) {
  const hex = String(text).trim();
  if (!/^[a-f0-9]{64}$/i.test(hex)) {
    throw new Error(`Encryption key file ${file} is malformed (expected 64 hex characters). ` +
      'Restore it from a backup; a new key would make every stored secret unreadable.');
  }
  return Buffer.from(hex, 'hex');
}

function warnIfOpen(file) {
  if (process.platform === 'win32') return;
  try {
    const mode = fs.statSync(file).mode & 0o077;
    if (mode) console.warn(`WARNING: encryption key file ${file} is readable by other users; run: chmod 600 ${file}`);
  } catch { /* stat failure is reported by the read itself */ }
}

function loadFromFile() {
  const file = keyFilePath();
  if (fs.existsSync(file)) {
    warnIfOpen(file);
    return { key: parseKeyFile(file, fs.readFileSync(file, 'utf8')), source: 'file', file, created: false };
  }

  fs.mkdirSync(path.dirname(file), { recursive: true });
  const hex = crypto.randomBytes(KEY_BYTES).toString('hex');
  try {
    // 'wx': never overwrite. If another process created it first, use theirs.
    fs.writeFileSync(file, `${hex}\n`, { flag: 'wx', mode: 0o600 });
    return { key: Buffer.from(hex, 'hex'), source: 'file', file, created: true };
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    return { key: parseKeyFile(file, fs.readFileSync(file, 'utf8')), source: 'file', file, created: false };
  }
}

function loadFromEnv(raw) {
  if (raw.length < KEY_BYTES) {
    throw new Error(`ENCRYPTION_KEY must be at least ${KEY_BYTES} characters (got ${raw.length}). ` +
      'Or unset it to use a generated key file instead.');
  }
  // Same derivation as before (first 32 characters as UTF-8 bytes), so existing secrets still decrypt.
  const key = Buffer.from(raw.slice(0, KEY_BYTES), 'utf-8').subarray(0, KEY_BYTES);
  if (key.length !== KEY_BYTES) throw new Error(`ENCRYPTION_KEY must give ${KEY_BYTES} bytes`);
  return { key, source: 'env' };
}

/** Load (and on first run create) the master key. Safe to call many times; throws on a bad key. */
function loadKey() {
  if (cached) return cached;
  const raw = process.env.ENCRYPTION_KEY;
  cached = raw ? loadFromEnv(raw) : loadFromFile();
  return cached;
}

/** Where the key came from, for the startup log. Never includes the key itself. */
function keyInfo() {
  const k = loadKey();
  return { source: k.source, file: k.file || null, created: !!k.created };
}

function encrypt(text) {
  const { key } = loadKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(text, 'utf-8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

function decrypt(encoded) {
  const { key } = loadKey();
  const parts = encoded.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted format');
  const iv = Buffer.from(parts[0], 'hex');
  const authTag = Buffer.from(parts[1], 'hex');
  const encrypted = parts[2];
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encrypted, 'hex', 'utf-8');
  decrypted += decipher.final('utf-8');
  return decrypted;
}

/** Tests only: forget the loaded key so the next call re-reads the environment and key file. */
function _reset() { cached = null; }

module.exports = { encrypt, decrypt, loadKey, keyInfo, _reset };
