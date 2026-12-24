// Writes the extension variants to out/ext-*. Keys are public keys only; the private halves are thrown away.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, ROOT } from '../lib/env.mjs';
const keysFile = join(ROOT, 'ext/keys.json');
const newKey = () => generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'der' } }).publicKey.toString('base64');
if (!existsSync(keysFile)) writeFileSync(keysFile, JSON.stringify({ main: newKey(), other: newKey() }, null, 2));
const keys = JSON.parse(readFileSync(keysFile, 'utf8'));
export const idOf = (key) => [...createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
export const IDS = { main: idOf(keys.main), other: idOf(keys.other) };
export function buildExt(name, { key = 'main', patch = {} } = {}) {
  const dir = join(OUT, `ext-${name}-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  cpSync(join(ROOT, 'ext/src'), dir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(ROOT, 'ext/src/manifest.json'), 'utf8'));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, key: keys[key], ...patch }, null, 2));
  return dir;
}
