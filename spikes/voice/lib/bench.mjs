// Runs in its own process, one engine: node bench.mjs <engine> <load|batch|live> [threads]. Prints one JSON line.
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ENGINES, open, readWav } from './engines.mjs';
import { align, norm } from './score.mjs';
const [, , id, mode, threads = '2', dirArg] = process.argv;
const root = fileURLToPath(new URL('../', import.meta.url));
const clips = JSON.parse(readFileSync(root + 'audio/index.json', 'utf8'));
const wav = (c) => readWav(`${root}audio/${c.id}.wav`);
const now = () => performance.now(), sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const base = process.memoryUsage().rss; let t = now();
const eng = open(id, dirArg ?? `${root}models/${id}`, { threads: +threads });
const out = { load1: Math.round(loadavg()[0]), id, mode, threads: +threads, loadMs: Math.round(now() - t) };
const batch = (x, lang) => { if (!eng.live) return eng.decode(x); const s = eng.start(lang); for (let i = 0; i < x.length; i += 1600) s.push(x.slice(i, i + 1600)); return s.finish(); };
if (mode === 'load') { t = now(); batch(wav(clips[0])); out.firstDecodeMs = Math.round(now() - t);
  // Best of 12 is close to what a quiet machine gives; the median shows this machine as it was.
  for (const c of ['Zuzana-3', 'Long-Samantha']) { const x = wav(clips.find((k) => k.id === c)), ms = []; for (let i = 0; i < (eng.live ? 4 : 12); i++) { t = now(); batch(x); ms.push(now() - t); } ms.sort((a, b) => a - b); (out.decode ??= {})[c] = { seconds: +(x.length / 16000).toFixed(1), best: Math.round(ms[0]), median: Math.round(ms[ms.length >> 1]) }; }
}

if (mode === 'batch') {
  batch(wav(clips[0])); out.clips = []; const cpu = process.cpuUsage();
  for (const c of clips) {
    const cz = c.set === 'czech'; if (cz && !ENGINES[id].languages) continue;
    if (cz) eng.language?.('cs');
    const x = wav(c); t = now(); const r = batch(x, ENGINES[id].languages && eng.live ? (cz ? 'cs' : 'en') : undefined); const ms = now() - t; // live engines take 'en', offline Parakeet detects the language itself
    if (cz) eng.language?.('en');
    out.clips.push({ id: c.id, ms, ...r });
  }
  const u = process.cpuUsage(cpu); out.cpuPerSecond = (u.user + u.system) / 1e6 / clips.reduce((a, c) => a + c.dur, 0);
}

if (mode === 'live') {
  const pick = ['Samantha-1', 'Samantha-3', 'Rishi-2', 'Rishi-10', 'Moira-8', 'Daniel-12', 'Zuzana-1', 'Zuzana-3', 'Zuzana-5', 'Zuzana-7', 'Long-Samantha'];
  out.clips = []; batch(wav(clips[0])); const cpu = process.cpuUsage(); let audio = 0;
  for (const cid of pick) {
    const c = clips.find((c) => c.id === cid), x = wav(c), partials = [], marks = []; audio += c.dur;
    const s = eng.start(ENGINES[id].languages ? 'en' : undefined), t0 = now(); let fed = 0, busy = 0;
    const clicks = c.clicks.map((k) => ({ k, at: (c.words[k].start + c.words[k].end) / 2 }));
    while (fed < x.length) {
      await sleep(t0 + (Math.min(fed + 1600, x.length) / 16) - now()); // a 100 ms chunk exists only once it has been spoken
      const have = Math.min(x.length, Math.max(fed + 1600, Math.floor((now() - t0) / 100) * 1600)), a = now(), r = s.push(x.slice(fed, have));
      fed = have; busy = Math.max(busy, now() - a);
      partials.push({ at: (now() - t0) / 1000, text: r.text });
    }
    const release = now(), r = await s.finish(); const finalMs = now() - release;
    // Mark placement without timestamps: decode only what was said up to the click and count the words.
    if (!eng.live) for (const { k, at } of clicks) marks.push({ k, words: norm(eng.decode(x.slice(0, Math.round(at * 16000))).text).length });
    out.clips.push({ id: cid, finalMs, busyMs: busy, partials, marks, ...r });
  }
  const u = process.cpuUsage(cpu); out.cpuPerSecond = (u.user + u.system) / 1e6 / audio;
}
out.rssMB = Math.round((process.memoryUsage().rss - base) / 1e6); out.peakMB = Math.round(process.resourceUsage().maxRSS / 1024 - base / 1e6);
console.log(JSON.stringify(out));
