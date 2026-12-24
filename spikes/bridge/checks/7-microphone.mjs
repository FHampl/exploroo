// Q10: getUserMedia in the hidden document, the side panel and an extension tab, with a fake device but the REAL prompt.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, sleep, until } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
import { answerPrompt, clickAction, connectUi, uiArgs } from '../lib/ui.mjs';
const wav = join(OUT, 'tone.wav');
const rate = 48000; const samples = rate * 2; const b = Buffer.alloc(44 + samples * 2);
b.write('RIFF', 0); b.writeUInt32LE(36 + samples * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples * 2, 40);
for (let i = 0; i < samples; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 0.5 * 32767), 44 + i * 2);
const fake = ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`,
  '--disable-features=AudioServiceOutOfProcess']; // the sandboxed audio service may not read the file and would deliver silence
const timed = (p) => Promise.race([p, sleep(6000).then(() => 'still waiting after 6 s')]);
main(async (browser, r) => {
  writeFileSync(wav, b);
  const port = browser === 'edge' ? 9381 : 9380;
  const s = await setup(browser, { args: [...uiArgs(port), ...fake] });
  const ui = await connectUi(port);
  const widgets = async () => (await ui.nodes()).filter((n) => n.kind === 'Widget' && !/BrowserWidget|fullscreen/.test(n.name)).map((n) => n.name);
  r.offscreenApis = await s.call('offscreenApis');
  r.offscreenBeforeGrant = await timed(s.call('mic'));
  const site = await s.br.open(`${s.sites.a}/one`);
  await s.br.send('Target.activateTarget', { targetId: site.targetId }); await sleep(600);
  await clickAction(ui);
  const target = await until(async () => (await s.br.targets()).find((t) => t.url.endsWith('/panel.html') && t.type !== 'tab'), 15000, 'panel');
  const panel = await s.br.attach(target.targetId); await sleep(800);
  const inPanel = panel.eval('hear()', true);
  await sleep(2000);
  r.panelPromptWidgets = await widgets();
  r.panelBeforeGrant = await timed(inPanel);
  await s.br.send('Target.activateTarget', { targetId: s.control.targetId }); await sleep(800);
  const inTab = s.control.eval('hear()', true);
  await sleep(1500);
  r.tabPromptWidgets = await widgets();
  r.tabPrompt = await answerPrompt(ui, { widget: /Permission/i, button: 0 }).catch((e) => e.message);
  r.tab = await timed(inTab);
  r.panelAfterGrant = await timed(panel.eval('hear()'));
  r.offscreenAfterGrant = await timed(s.call('mic'));
  await s.done();
  const t = await setup(browser, { args: [...fake, '--use-fake-ui-for-media-stream'] });
  r.offscreenWithFakeUi = await timed(t.call('mic'));
  await t.done();
});
