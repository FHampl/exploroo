import { open, sleep } from './browser.mjs';

const SAME = { 'password field': 'textbox', canvas: 'Canvas', term: 'term', status: 'status' };
const norm = (t) => (t ?? '').replace(/[^\p{L}\p{N}%.,-]+/gu, ' ').trim().toLowerCase();

/** Compares our role and name with Chrome's own accessibility tree, element by element. */
export async function a11y(browser, base) {
  const out = [];
  for (const app of ['orders', 'dashboard?rows=12', 'components', 'secrets']) {
    const tab = await open(browser, `${base}/${app}`);
    const { page } = tab;
    await sleep(600);
    const cdp = await page.context().newCDPSession(page);
    await tab.ask({ t: 'mode', mode: 'mark' });
    let same = 0;
    const differ = [];
    const targets = (await page.locator('h1,h2,button,a,input,select,textarea,canvas,th').all()).slice(0, 60);
    for (const target of targets) {
      await target.scrollIntoViewIfNeeded();
      const b = await target.boundingBox();
      if (!b?.width) continue;
      await page.mouse.click(b.x + Math.min(b.width / 2, 12), b.y + b.height / 2);
      const { marks } = await tab.ask({ t: 'look' });
      const about = marks.at(-1)?.about;
      const { result } = await cdp.send('Runtime.evaluate', { expression: `(()=>{let r=document,e;for(;;){const h=r.elementFromPoint(${b.x + Math.min(b.width / 2, 12)},${b.y + b.height / 2});if(!h||h===e)break;e=h;if(!h.shadowRoot)break;r=h.shadowRoot}return e?.closest('h1,h2,button,a,input,select,textarea,canvas,th')})()` });
      if (!result.objectId || !about) continue;
      const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
      const chrome = { role: nodes[0].role?.value, name: nodes[0].name?.value ?? '' };
      const role = SAME[about.role] ?? about.role;
      if (role.toLowerCase() === String(chrome.role).toLowerCase() && norm(about.name) === norm(chrome.name)) same += 1;
      else differ.push(`${about.role} "${about.name}" / ${chrome.role} "${chrome.name}"`);
      await tab.ask({ t: 'clear' });
    }
    out.push({ name: `role and name agree with Chrome: ${app.split('?')[0]}`, ok: differ.length <= 0.1 * (same + differ.length), detail: `${same} of ${same + differ.length}${differ.length ? `; ${differ.slice(0, 4).join('; ')}` : ''}` });
    await page.close();
  }
  return out;
}
