// Installs a model pack: resumable, checked by sha256, visible to the hub only when complete.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { join } from 'node:path';

const size = (p) => (existsSync(p) ? statSync(p).size : 0);
async function sha256(path) {
  const h = createHash('sha256');
  for await (const c of createReadStream(path)) h.update(c);
  return h.digest('hex');
}

async function fetchFile(file, dest, { signal, onProgress, stopAfter = Infinity }) {
  if (size(dest) === file.size && (await sha256(dest)) === file.sha256) return;
  const part = `${dest}.part`;
  if (size(part) > file.size) rmSync(part);
  const from = size(part);
  if (from < file.size) {
    const res = await fetch(file.url, { headers: from ? { range: `bytes=${from}-` } : {}, signal });
    if (!res.ok) throw new Error(`${file.name}: HTTP ${res.status}`);
    const resumed = res.status === 206;
    let got = resumed ? from : 0;
    const count = async function* (src) {
      for await (const c of src) {
        yield c; got += c.length; onProgress?.(file.name, got, file.size);
        if (got >= stopAfter) throw new Error('interrupted (test)');
      }
    };
    await pipeline(Readable.fromWeb(res.body), count, createWriteStream(part, { flags: resumed ? 'a' : 'w' }));
  }
  if ((await sha256(part)) !== file.sha256) { rmSync(part); throw new Error(`${file.name}: checksum mismatch, deleted`); }
  renameSync(part, dest);
}

export function isInstalled(root, id, pack) {
  const mark = join(root, id, 'pack.json');
  return existsSync(mark) && JSON.parse(readFileSync(mark, 'utf8')).revision === pack.revision
    && pack.files.every((f) => size(join(root, id, f.name)) === f.size);
}

export async function installPack(root, id, pack, opts = {}) {
  const dir = join(root, id);
  if (isInstalled(root, id, pack)) return dir; // no network at all
  mkdirSync(dir, { recursive: true });
  for (const f of pack.files) await fetchFile(f, join(dir, f.name), opts);
  writeFileSync(join(dir, 'pack.json'), JSON.stringify({ id, revision: pack.revision })); // written last: its presence means complete
  return dir;
}
