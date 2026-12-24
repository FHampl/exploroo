import { randomBytes, randomInt } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { countColour, open, shots, sleep } from './browser.mjs';

const alnum = (n) => randomBytes(n * 2).toString('base64url').replace(/[-_]/g, '').slice(0, n - 2) + 'a7';
const digits = (n) => Array.from({ length: n }, () => randomInt(1, 10)).join('');
function card() {
  const body = `4${digits(14)}`;
  const sum = [...body].reverse().reduce((s, d, i) => s + (i % 2 ? +d : d * 2 > 9 ? d * 2 - 9 : d * 2), 0);
  return (body + ((10 - (sum % 10)) % 10)).replace(/(.{4})(?=.)/g, '$1 ');
}
const generate = () => ({
  password: alnum(14), shown: alnum(14), card: card(), cvc: digits(3), otp: digits(6), apiKey: alnum(24), plain: `Nick${alnum(8)}`,
  area: `area${alnum(9)}`, edit: `edit${alnum(9)}`, jwt: `eyJ${alnum(20)}.${alnum(30)}.${alnum(30)}`, live: `sk_live_${alnum(24)}`, cardText: card(),
  labelled: alnum(10), split: digits(6), attr: alnum(32), idToken: alnum(28), query: alnum(16), closed: digits(4), bearer: alnum(30),
});

/** Every element on a page full of fresh secrets is described. No secret may appear in any of it. */
export async function redaction(browser, base) {
  const secrets = generate();
  const tab = await open(browser, `${base}/secrets`, { fn: (s) => (window.__secrets = s), arg: secrets });
  const { page } = tab;
  await sleep(700);
  await tab.ask({ t: 'mode', mode: 'mark' });
  const targets = await page.locator('main :is(h1,label,input,textarea,p,span,b,button,a,s-box)').all();
  let picked = 0;
  const labels = [];
  for (const target of targets) {
    const b = await target.boundingBox();
    if (!b?.width) continue;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    labels.push((await tab.ask({ t: 'look' })).outline?.label);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    picked += 1;
  }
  const { marks } = await tab.ask({ t: 'look' });
  const said = JSON.stringify([marks.map((m) => m.about), labels]);
  const flat = said.replace(/\s/g, '');
  const leaks = Object.entries(secrets).filter(([, v]) => flat.includes(v.replace(/\s/g, ''))).map(([k]) => k);

  await tab.ask({ t: 'clear' });
  await tab.ask({ t: 'mode', mode: 'off' });
  const areas = await tab.areas();
  const url = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;
  const painted = await tab.picture({ url, width: areas.width, masks: areas.sensitive, max: 2560 });
  const png = Buffer.from(painted.base64, 'base64');
  await writeFile(`${shots}redaction-painted.png`, png);
  const missed = [];
  const mustCover = { pw: 'input', shown: 'input', card: 'input', cvc: 'input', otp: 'input', key: 'input', jwt: '', live: '', cardtext: '', labelled: '', splitvalue: '' };
  for (const id of Object.keys(mustCover)) {
    const b = await page.locator(`[data-t=${id}]`).boundingBox();
    const box = mustCover[id] ? { x: b.x + 2, y: b.y + 2, w: b.width - 4, h: b.height - 4 } : { x: b.x + 1, y: b.y + 6, w: 30, h: 8 };
    const dark = await countColour(browser.worker, png, areas.width, box, [26, 27, 31]);
    if (dark < box.w * box.h * 4 * 0.95) missed.push(id);
  }
  const inClosedRoot = areas.sensitive.length >= Object.keys(mustCover).length + 2;
  await page.close();
  return [
    { name: `no secret in ${picked} descriptors and labels (${Object.keys(secrets).length} secrets)`, ok: !leaks.length && marks.length === picked, detail: leaks.join() || `${marks.length} marks` },
    { name: 'secrets are painted over in the picture', ok: !missed.length && inClosedRoot, detail: missed.join() || `${areas.sensitive.length} areas` },
  ];
}
