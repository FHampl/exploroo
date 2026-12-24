// One started browser with the hub installed and the extension loaded, plus a control page to call the worker.
import { buildExt, IDS } from '../ext/build.mjs';
import { installHost } from '../hub/install.mjs';
import { launch } from './browser.mjs';
import { newProfile, startSites } from './env.mjs';

export async function setup(browser, { patch, launcher, allowed = [IDS.main], args, url } = {}) {
  const profile = newProfile(browser);
  const hubLog = installHost(profile, allowed, { launcher });
  const br = await launch(browser, { profile, args, url });
  const id = await br.load(buildExt(`main-${browser}`, { patch }));
  const sites = await startSites();
  const control = await br.open(`chrome-extension://${id}/page.html`);
  const call = async (name, arg) => {
    try { return await control.eval(`call(${JSON.stringify(name)}, ${JSON.stringify(arg)})`); } catch (e) { return { error: e.message.split('\n')[0] }; }
  };
  return { br, id, sites, control, call, hubLog, profile, done: async () => { await br.close(); sites.close(); } };
}
async function run(check, browser) {
  const r = {}; // filled step by step, so a failure still shows what was learned before it
  try { await check(browser, r); return r; } catch (e) { return { ...r, FAILED: e.stack }; }
}
// Runs one check for the browsers named on the command line (default: both) and prints one JSON object each.
export async function main(check) {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'edge'];
  const results = await Promise.all(names.map(async (b) => [b, await run(check, b)]));
  console.log(JSON.stringify(Object.fromEntries(results), null, 2));
  process.exit(results.some(([, r]) => r.FAILED) ? 1 : 0);
}
