// 1. transcription with every network call refused by macOS; 2. install: interrupted, resumed, corrupted, used offline.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPack } from './install.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)), id = process.argv[2] ?? 'parakeet-v3';
const deny = ['-p', '(version 1)(allow default)(deny network*)'];
const net = spawnSync('sandbox-exec', [...deny, 'node', '-e', "fetch('https://huggingface.co').then(()=>console.log('REACHED'),e=>console.log('refused',e.cause?.code))"]).stdout.toString().trim();
console.log('network inside the sandbox:', net);
const code = `import {open,readWav} from ${JSON.stringify(root + 'lib/engines.mjs')};const e=open(${JSON.stringify(id)},${JSON.stringify(root + 'models/' + id)});for(const c of ['Samantha-1','Zuzana-3'])console.log('  '+c+': '+(e.live?(()=>{const s=e.start('en');s.push(readWav(${JSON.stringify(root + 'audio/')}+c+'.wav'));return s.finish()})():e.decode(readWav(${JSON.stringify(root + 'audio/')}+c+'.wav'))).text)`;
console.log(`${id} inside the sandbox:\n` + execFileSync('sandbox-exec', [...deny, 'node', '--input-type=module', '-e', code]).toString().trimEnd());

const pack = JSON.parse(readFileSync(root + 'packs.json'))['moonshine-tiny-en'], dir = mkdtempSync(join(tmpdir(), 'pack-')), enc = pack.files[1], at = (n) => join(dir, 't', n);
const one = { ...pack, files: [enc] };
await installPack(dir, 't', one, { stopAfter: enc.size / 3 }).catch((e) => console.log('install stopped:', e.message, '| marked installed:', existsSync(at('pack.json'))));
await new Promise((r) => setTimeout(r, 50));
const kept = statSync(at(enc.name + '.part')).size; let firstSeen;
await installPack(dir, 't', one, { onProgress: (_, got) => { firstSeen ??= got; } });
console.log(`resumed from ${kept} of ${enc.size} bytes (first progress ${firstSeen}), checksum ok, installed: ${existsSync(at('pack.json'))}`);
const realFetch = globalThis.fetch; globalThis.fetch = () => { throw new Error('network used'); };
await installPack(dir, 't', one); console.log('installed pack opens with no network call'); globalThis.fetch = realFetch;
rmSync(at('pack.json')); rmSync(at(enc.name)); writeFileSync(at(enc.name + '.part'), Buffer.alloc(enc.size)); // damaged download of the right length
await installPack(dir, 't', one).catch((e) => console.log('damaged file:', e.message));
rmSync(dir, { recursive: true });
