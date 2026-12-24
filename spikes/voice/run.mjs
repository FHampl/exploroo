// Reproduces the table in RESULT.md. Usage: node spikes/voice/run.mjs [engine ...] [--fresh]
// Downloads the packs it needs, builds the test speech silently, then measures each engine in its own process.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ENGINES } from './lib/engines.mjs';
import { installPack } from './lib/install.mjs';
import { align, mean, norm, quantile } from './lib/score.mjs';
const run = promisify(execFile), root = fileURLToPath(new URL('./', import.meta.url));
const args = process.argv.slice(2), fresh = args.includes('--fresh'), names = args.filter((a) => !a.startsWith('--'));
const ids = names.length ? names : Object.keys(ENGINES), packs = JSON.parse(readFileSync(root + 'packs.json', 'utf8'));
if (!existsSync(root + 'audio/index.json')) console.error((await run('node', [root + 'lib/make-audio.mjs'])).stdout);
const clips = Object.fromEntries(JSON.parse(readFileSync(root + 'audio/index.json', 'utf8')).map((c) => [c.id, c]));
for (const id of ids) await installPack(root + 'models', id, packs[id]);

const bench = async (id, mode, threads = 2) => {
  const f = `${root}audio/bench-${id}-${mode}-${threads}.json`;
  if (fresh || !existsSync(f)) writeFileSync(f, (await run('node', [root + 'lib/bench.mjs', id, mode, threads], { maxBuffer: 1e9 })).stdout);
  return JSON.parse(readFileSync(f, 'utf8'));
};
const raw = Object.fromEntries(ids.map((id) => [id, {}]));
for (const id of ids) for (const m of ['load', 'batch']) raw[id][m] = await bench(id, m); // alone, so speed is not disturbed
const queue = [...ids]; await Promise.all([1, 2, 3].map(async () => { for (let id; (id = queue.shift());) raw[id].live = await bench(id, 'live'); }));

function wer(list) { let e = 0, n = 0, ok = 0; for (const r of list) { const ref = norm(clips[r.id].ref), a = align(ref, norm(r.text)); e += a.errors; n += ref.length; ok += a.errors === 0; } return n ? { wer: (100 * e) / n, exact: `${ok}/${list.length}` } : null; }
function timing(list) { // word start error, and where a click in the middle of every word would land
  const d = [], place = [], pairs = [];
  for (const r of list) { if (!r.words) continue; const c = clips[r.id], ref = c.words.map((w) => norm(w.w).join('')), hyp = r.words.map((w) => norm(w.w).join('')), a = align(ref, hyp); pairs.push([c, r, a]); a.map.forEach((h, k) => { if (h >= 0 && a.same[k]) d.push(r.words[h].start - c.words[k].start); }); }
  if (!d.length) return null; const bias = quantile(d, 0.5);
  for (const [c, r, a] of pairs) c.words.forEach((w, k) => { if (a.map[k] < 0) return; const click = (w.start + w.end) / 2; let h = -1; r.words.forEach((x, i) => { if (x.start - bias <= click) h = i; }); place.push(h - a.map[k]); });
  return { bias, p90: quantile(d.map((x) => Math.abs(x - bias)), 0.9), exact: 100 * mean(place.map((x) => +(x === 0))), near: 100 * mean(place.map((x) => +(Math.abs(x) <= 1))) };
}
function lag(list) { // from the end of a word to the moment it is on screen and stays
  const out = [], first = []; let changed = 0, shown = 0;
  for (const r of list) { const c = clips[r.id], fin = norm(r.text), a = align(norm(c.ref), fin), all = [...r.partials.map((p) => ({ at: p.at, w: norm(p.text) })), { at: c.dur + r.finalMs / 1000, w: fin }];
    if (norm(c.ref).length !== c.words.length) continue;
    a.map.forEach((h, k) => { if (h < 0) return; let i = all.length - 1; while (i > 0 && all[i - 1].w[h] === fin[h]) i--; out.push(all[i].at - c.words[k].end); first.push(all.find((p) => p.w.length > h).at - c.words[k].end); });
    for (let i = 1; i < all.length; i++) all[i - 1].w.forEach((w, j) => { shown++; if (all[i].w[j] !== w) changed++; }); }
  return { p50: quantile(out, 0.5), p90: quantile(out, 0.9), first50: quantile(first, 0.5), flicker: (100 * changed) / shown };
}
const pct = (x) => (x ? x.wer.toFixed(1) : '-'), n = (x, k = 0) => (x == null ? '-' : x.toFixed(k));
const rows = ids.map((id) => {
  const { load, batch, live } = raw[id], set = (s, f = () => true) => batch.clips.filter((r) => clips[r.id].set === s && f(clips[r.id]));
  const tm = timing(set('clean')), lg = lag(live.clips), short = live.clips.filter((c) => !c.id.startsWith('Long')), long = live.clips.find((c) => c.id.startsWith('Long'));
  const pre = live.clips.flatMap((r) => r.marks.map((m) => { const ref = norm(clips[r.id].ref), a = align(ref, norm(r.text)); return m.words - 1 - (a.map[m.k] ?? 0); }));
  return { engine: id, MB: Math.round(packs[id].bytes / 1e6), 'WER native+accents': pct(wer(set('clean', (c) => c.v !== 'Zuzana'))), 'Indian': pct(wer(set('clean', (c) => c.v === 'Rishi'))), 'Czech accent': pct(wer(set('clean', (c) => c.v === 'Zuzana'))), 'exact (Cz)': wer(set('clean', (c) => c.v === 'Zuzana')).exact,
    noise: pct(wer(set('noise'))), long: pct(wer(set('long'))), 'raw Cz voice': pct(wer(set('raw-czech-voice'))), 'Czech lang': pct(wer(set('czech'))), 'WER live': pct(wer(live.clips)),
    'load ms': load.loadMs, '4.6 s decode ms': `${load.decode['Zuzana-3'].best}/${load.decode['Zuzana-3'].median}`, RTF: n(batch.clips.reduce((a, c) => a + c.ms, 0) / 1000 / batch.clips.reduce((a, c) => a + clips[c.id].dur, 0), 3), 'final ms': `${n(quantile(short.map((c) => c.finalMs), 0.5))}/${n(Math.max(...short.map((c) => c.finalMs)))}`, 'final long': n(long.finalMs),
    'word shown p50/p90 s': `${n(lg.p50, 2)}/${n(lg.p90, 2)}`, 'first p50': n(lg.first50, 2), 'changed %': n(lg.flicker, 1), 'max block ms': n(Math.max(...live.clips.map((c) => c.busyMs))), 'CPU live %': n(live.cpuPerSecond * 100),
    'ts bias ms': tm ? n(tm.bias * 1000) : '-', 'ts p90 ms': tm ? n(tm.p90 * 1000) : '-', 'click exact/±1 %': tm ? `${n(tm.exact)}/${n(tm.near)}` : pre.length ? `prefix ${n(100 * mean(pre.map((x) => +(x === 0))))}/${n(100 * mean(pre.map((x) => +(Math.abs(x) <= 1))))}` : '-', 'RSS MB': live.peakMB, 'system load': `${batch.load1}/${live.load1}` };
});
const cols = Object.keys(rows[0]), md = [cols, cols.map(() => '---'), ...rows.map((r) => cols.map((c) => r[c]))].map((r) => `| ${r.join(' | ')} |`).join('\n');
console.log(md); if (!names.length) writeFileSync(root + 'results.md', md + '\n');
