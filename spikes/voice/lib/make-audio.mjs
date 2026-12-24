// Builds audio/*.wav and audio/index.json with the true start and end of every word. Plays nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REMARKS, CZECH, VOICES } from './remarks.mjs';
const dir = fileURLToPath(new URL('../audio/', import.meta.url)), here = fileURLToPath(new URL('./', import.meta.url));
mkdirSync(dir, { recursive: true });
const bin = dir + 'say-marks';
if (!existsSync(bin)) execFileSync('swiftc', ['-O', here + 'say-marks.swift', '-o', bin]);

const jobs = [];
for (const [v, accent] of VOICES) REMARKS.forEach(([ref, cs, clicks], i) => jobs.push({ id: `${v}-${i + 1}`, set: 'clean', v, accent, ref, say: v === 'Zuzana' ? cs : ref, clicks }));
REMARKS.forEach(([ref, , clicks], i) => jobs.push({ id: `ZuzanaRaw-${i + 1}`, set: 'raw-czech-voice', v: 'Zuzana', accent: 'Czech letter rules (extreme)', ref, say: ref, clicks }));
CZECH.forEach((t, i) => jobs.push({ id: `Czech-${i + 1}`, set: 'czech', v: 'Zuzana', accent: 'Czech language', ref: t, say: t, clicks: [] }));

const lines = execFileSync(bin, { input: jobs.map((j) => `${j.v}\t${dir}${j.id}\t${j.say}\n`).join(''), maxBuffer: 1e8, stdio: ['pipe', 'pipe', 'ignore'] }).toString().trim().split('\n').map((l) => JSON.parse(l));
function to16k(x, rate) { // windowed-sinc resampling
  const n = Math.floor(x.length * 16000 / rate), y = new Float32Array(n), c = 16000 / rate * 0.95, W = 24;
  for (let i = 0; i < n; i++) { const p = i * rate / 16000, a = Math.max(0, Math.ceil(p - W)), b = Math.min(x.length - 1, Math.floor(p + W)); let s = 0;
    for (let k = a; k <= b; k++) { const d = k - p, z = Math.PI * d * c; s += x[k] * (d === 0 ? c : Math.sin(z) / (Math.PI * d)) * (0.5 + 0.5 * Math.cos(Math.PI * d / W)); } y[i] = s; }
  return y;
}
function wav(path, x) { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF'); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); writeFileSync(path, b); }
const index = [], audio = {};
jobs.forEach((j, n) => {
  const m = lines[n]; if (m.error) throw Error(`${j.v}: ${m.error}`);
  const raw = readFileSync(m.out + '.f32'); rmSync(m.out + '.f32');
  let x = to16k(new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), m.rate);
  const win = 160, loud = []; for (let i = 0; i + win <= x.length; i += win) { let e = 0; for (let k = 0; k < win; k++) e += x[i + k] ** 2; loud.push(Math.sqrt(e / win) > 0.008); }
  const first = loud.indexOf(true) / 100, last = (loud.lastIndexOf(true) + 1) / 100;
  // cut to 150 ms before speech and 200 ms after it: the talk key is pressed just before and released just after
  const cut = Math.max(0, first - 0.15), end = Math.min(x.length / 16000, last + 0.2);
  x = x.slice(Math.round(cut * 16000), Math.round(end * 16000));
  const starts = m.marks.map(([, , b]) => Math.max(first, b / 4 / m.rate) - cut);
  const words = j.ref.split(/\s+/); if (starts.length !== words.length) throw Error(`${j.id}: ${starts.length} marks for ${words.length} words`);
  j.words = words.map((w, i) => ({ w, start: +starts[i].toFixed(3), end: +(starts[i + 1] ?? last - cut).toFixed(3) }));
  j.dur = +(x.length / 16000).toFixed(3); audio[j.id] = x; index.push(j);
});
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const power = (x) => x.reduce((a, v) => a + v * v, 0) / x.length;
for (const j of index.filter((j) => j.set === 'clean' && ['Samantha', 'Rishi', 'Zuzana'].includes(j.v))) { // pink noise plus a second talker, 10 dB below the speech
  const x = audio[j.id], other = audio[`Karen-${1 + (+j.id.split('-')[1] % 12)}`]; let b0 = 0, b1 = 0, b2 = 0;
  const pink = x.map(() => { const w = rnd(); b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; return b0 + b1 + b2 + w * .1848; });
  const kp = Math.sqrt(1 / power(pink)), ko = Math.sqrt(1 / power(other)); const mix = pink.map((v, i) => v * kp * .8 + other[i % other.length] * ko * .6), g = Math.sqrt(power(x) / power(mix) / 10);
  const id = `Noise-${j.id}`; audio[id] = x.map((v, i) => v + mix[i] * g); index.push({ ...j, id, set: 'noise' });
}
for (const v of ['Samantha', 'Rishi', 'Zuzana']) { // a 20 s remark: five clips joined with 0.3 s pauses
  const parts = [1, 4, 8, 10, 12].map((n) => index.find((j) => j.id === `${v}-${n}`)), pcm = [], words = []; let t = 0;
  for (const p of parts) { pcm.push(...audio[p.id], ...new Float32Array(4800)); words.push(...p.words.map((w) => ({ w: w.w, start: w.start + t, end: w.end + t }))); t += audio[p.id].length / 16000 + 0.3; }
  const id = `Long-${v}`; audio[id] = Float32Array.from(pcm).slice(0, pcm.length - 4800);
  index.push({ id, set: 'long', v, accent: 'long', ref: parts.map((p) => p.ref).join(' '), clicks: [], words, dur: audio[id].length / 16000 });
}
for (const j of index) wav(`${dir}${j.id}.wav`, audio[j.id]);
writeFileSync(dir + 'index.json', JSON.stringify(index));
console.log(index.length, 'clips,', index.reduce((a, j) => a + j.dur, 0).toFixed(0), 's of speech');
