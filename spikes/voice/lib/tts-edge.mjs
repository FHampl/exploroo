// Installed Microsoft Edge, throwaway profile, muted: which voices are local, and how fast speech starts and stops.
import http from 'node:http';
import { chromium } from 'playwright';
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<button>go</button>'); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
try {
  const p = await b.newPage(); await p.goto(`http://localhost:${srv.address().port}/`); await p.click('button');
  console.log('Edge', b.version(), JSON.stringify(await p.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 60 && !speechSynthesis.getVoices().length; i++) await wait(50); await wait(1500);
    const all = speechSynthesis.getVoices(), local = all.filter((v) => v.localService), word = [], stop = [];
    const v = local.find((v) => /Samantha/.test(v.name)) ?? local.find((v) => v.lang.startsWith('en'));
    if (v) for (let i = 0; i < 6; i++) { const u = new SpeechSynthesisUtterance('I drafted a bug about the quote total on the trip page.'); u.volume = 0; u.voice = v; const t = performance.now();
      await new Promise((r) => { setTimeout(r, 4000); u.onerror = r; u.onboundary = () => { word.push(Math.round(performance.now() - t)); u.onboundary = null; r(); }; speechSynthesis.speak(u); });
      const c = performance.now(); speechSynthesis.cancel(); while (speechSynthesis.speaking && performance.now() - c < 2000) await wait(1); stop.push(Math.round(performance.now() - c)); await wait(100); }
    return { voices: all.length, local: local.length, remote: all.filter((v) => !v.localService).slice(0, 4).map((v) => v.name), used: v?.name, defaultVoice: all.find((v) => v.default)?.name, word, stop };
  })));
} finally { await b.close(); srv.close(); }
