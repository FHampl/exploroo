// `say` as a hub process, silent: how soon the first audio exists, and how fast a kill takes effect.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const text = 'I drafted a bug about the quote total. It says the total on the trip page does not match the quote.';
const dir = mkdtempSync(join(tmpdir(), 'say-')), size = (f) => { try { return statSync(f).size; } catch { return 0; } };
const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
const first = [], full = [], kill = [];
for (let i = 0; i < 10; i++) {
  const f = join(dir, `${i}.wav`), t = performance.now(), p = spawn('say', ['-o', f, '--data-format=LEI16@16000', text]);
  let seen; const poll = setInterval(() => { if (!seen && size(f) > 4096 + 320) seen = performance.now() - t; }, 1);
  await new Promise((r) => p.on('exit', r)); clearInterval(poll); full.push(performance.now() - t); first.push(seen ?? full.at(-1));
}
for (let i = 0; i < 10; i++) { const p = spawn('say', ['-o', join(dir, `k${i}.wav`), text.repeat(20)]); await new Promise((r) => setTimeout(r, 150)); const t = performance.now(); p.kill('SIGKILL'); await new Promise((r) => p.on('exit', r)); kill.push(performance.now() - t); }
rmSync(dir, { recursive: true });
const f = (a) => `${q(a, 0.5).toFixed(0)}/${q(a, 1).toFixed(0)}`;
console.log(`say to file, median/max ms: first audio bytes ${f(first)}, whole reply rendered ${f(full)}, process gone after kill ${f(kill)}`);
