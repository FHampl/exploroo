// speechSynthesis in a page, an offscreen document and a side panel, and chrome.tts in the worker. Volume 0 throughout.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const ext = fileURLToPath(new URL('../tts-extension', import.meta.url)), profile = mkdtempSync(join(tmpdir(), 'tts-'));
const headed = process.argv.includes('--headed');
const ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: !headed, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--mute-audio', '--window-position=3000,3000'] });
const med = (a) => (a?.length ? `${[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(0)}/${Math.max(...a).toFixed(0)}` : '-');
const show = (n, r) => console.log(n.padEnd(34), r ? `voices ${r.voices} (local ${r.local}) ${r.voice} | start ${med(r.start)} ms, first word ${med(r.word)} ms, stop ${med(r.stop)} ms | errors ${r.errors.join() || 'none'}` : 'NO RESULT');
try {
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  const get = async (k) => { for (let i = 0; i < 300; i++) { const r = await sw.evaluate((k) => globalThis.results[k], k); if (r) return r; await new Promise((r) => setTimeout(r, 100)); } };
  show('chrome.tts in the worker', await sw.evaluate(() => chromeTts()));
  await sw.evaluate(() => offscreen()); show('speechSynthesis, offscreen', await get('offscreen'));
  const p = await ctx.newPage(); await p.goto(`${sw.url().replace('worker.js', 'page.html')}`); await p.click('#open'); show('speechSynthesis, side panel', await get('side'));
} finally { await ctx.close(); rmSync(profile, { recursive: true, force: true }); }
