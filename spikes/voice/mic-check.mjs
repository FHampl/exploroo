// Asks macOS for the real microphone through a headed Chromium. Stores no audio, only a level.
import http from 'node:http';
import { chromium } from 'playwright';
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Exploroo mic check</title><h1>Exploroo microphone check</h1><p>Please allow the microphone. Only a 2 second level is read; no audio is stored.</p>'); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const url = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch({ headless: false });
const log = (o) => console.log(JSON.stringify({ t: new Date().toISOString(), ...o }));
try {
  const ctx = await browser.newContext({ permissions: ['microphone'] });
  const page = await ctx.newPage();
  await page.goto(url); await page.bringToFront(); log({ step: 'opened' });
  const res = await Promise.race([page.evaluate(async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      const c = new AudioContext(); const a = c.createAnalyser(); c.createMediaStreamSource(s).connect(a);
      const b = new Float32Array(a.fftSize); let peak = 0, rms = 0, n = 0; const end = performance.now() + 2000;
      while (performance.now() < end) { a.getFloatTimeDomainData(b); let e = 0; for (const v of b) { e += v * v; peak = Math.max(peak, Math.abs(v)); } rms += Math.sqrt(e / b.length); n++; await new Promise((r) => setTimeout(r, 50)); }
      const t = s.getAudioTracks()[0]; const out = { granted: true, rms: rms / n, peak, muted: t.muted, state: c.state, rate: c.sampleRate };
      s.getTracks().forEach((x) => x.stop()); return out;
    } catch (e) { return { granted: false, error: `${e.name}: ${e.message}` }; }
  }), new Promise((r) => setTimeout(() => r({ granted: false, error: 'no answer in 5 minutes' }), 300000))]);
  log(res);
} finally { await browser.close(); srv.close(); }
