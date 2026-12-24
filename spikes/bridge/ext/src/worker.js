// The worker under test. bootId changes every time the browser starts it again.
const HOST = 'dev.exploroo.hub';
const bootId = crypto.randomUUID().slice(0, 8);
const bootedAt = Date.now();
let port = null;
let lastDisconnect = null;
const waiters = [];
const log = [];
globalThis.net = [];

function connect() {
  if (port) return;
  port = chrome.runtime.connectNative(HOST);
  port.onMessage.addListener((m) => { if (m.kind !== 'beat') waiters.shift()?.resolve(m); });
  port.onDisconnect.addListener(() => {
    lastDisconnect = chrome.runtime.lastError?.message ?? 'no error';
    port = null;
    for (const w of waiters.splice(0)) w.reject(new Error(lastDisconnect));
  });
  port.postMessage({ kind: 'hello', bootId });
  return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
}
const ask = (m) => new Promise((resolve, reject) => { waiters.push({ resolve, reject }); port.postMessage(m); });
// A covered or minimised window produces no frame and the call then never settles, so it needs its own limit.
const within = (ms, promise) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(`no picture within ${ms} ms`)), ms))]);
const shot = async (windowId) => {
  const started = Date.now();
  const url = await within(4000, chrome.tabs.captureVisibleTab(windowId, { format: 'png' }));
  return { ok: url.startsWith('data:image/png'), ms: Date.now() - started };
};
async function offscreen() {
  if (!(await chrome.offscreen.hasDocument())) await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: 'talk key' });
}
globalThis.seen = [];
const SCRIPTS = [
  { id: 'main', js: ['main-world.js'], world: 'MAIN' },
  { id: 'layer', js: ['layer.js'], world: 'ISOLATED' },
];
async function watch(origins) {
  const old = await chrome.scripting.getRegisteredContentScripts();
  if (old.length) await chrome.scripting.unregisterContentScripts();
  if (!origins.length) return [];
  await chrome.scripting.registerContentScripts(SCRIPTS.map((x) => ({ ...x, matches: origins, runAt: 'document_start', allFrames: true, persistAcrossSessions: false })));
  return (await chrome.scripting.getRegisteredContentScripts()).map((x) => `${x.id} ${x.world} ${x.matches}`);
}
// Registration only affects later page loads. A page that is already open needs one direct injection.
async function injectOpenTabs(origins) {
  const tabs = await chrome.tabs.query({ url: origins });
  for (const tab of tabs) for (const x of SCRIPTS) await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: x.js, world: x.world });
  return tabs.length;
}
const calls = {
  hubBeat: () => ask({ kind: 'beat-every', ms: 20000 }),
  workerBeat: () => { setInterval(() => ask({ kind: 'ping' }), 20000); },
  offscreen: () => offscreen(),
  offscreenPort: async () => { await offscreen(); return chrome.runtime.sendMessage({ offscreen: 'connect' }); },
  whoami: () => ({ bootId, ageMs: Date.now() - bootedAt, connected: !!port, lastDisconnect }),
  connect: async () => connect(),
  disconnect: () => { port?.disconnect(); port = null; },
  ask: (m) => ask(m),
  blob: (size) => ask({ kind: 'blob', data: 'x'.repeat(size) }),
  shot: async (windowId) => shot(windowId ?? (await chrome.windows.getLastFocused()).id),
  watch: (origins) => watch(origins),
  injectOpenTabs: (origins) => injectOpenTabs(origins),
  seen: () => globalThis.seen,
  clear: () => { globalThis.seen.length = 0; globalThis.net.length = 0; },
  mic: async (arg) => { await offscreen(); return chrome.runtime.sendMessage({ offscreen: 'mic', arg }); },
  offscreenApis: async () => { await offscreen(); return chrome.runtime.sendMessage({ offscreen: 'apis' }); },
  stream: async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const id = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    await offscreen();
    return chrome.runtime.sendMessage({ offscreen: 'stream', arg: id });
  },
  frame: () => chrome.runtime.sendMessage({ offscreen: 'frame' }),
  relisten: () => listen(),
  log: () => log,
  net: () => globalThis.net,
  behavior: (openPanelOnActionClick) => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick }),
  permissions: () => chrome.permissions.getAll(),
  closePanel: () => chrome.runtime.sendMessage({ panel: 'close' }).catch(() => {}),
  panel: async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length,
};
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.layer) { globalThis.seen.push({ ...m.layer, page: sender.url }); return; }
  if (!(m.call in calls)) return;
  Promise.resolve().then(() => calls[m.call](m.arg)).then((value) => reply({ value }), (e) => reply({ error: e.message }));
  return true;
});
chrome.action.onClicked.addListener((tab) => { log.push({ clicked: tab.url }); chrome.sidePanel.open({ windowId: tab.windowId }).then(() => log.push('panel opened'), (e) => log.push(e.message)); });
chrome.commands.onCommand.addListener((c, tab) => { log.push({ command: c, url: tab?.url }); chrome.sidePanel.open({ windowId: tab.windowId }).then(() => log.push('panel opened'), (e) => log.push(e.message)); });
const filter = { urls: ['<all_urls>'] };
const onDone = (d) => globalThis.net.push({ kind: 'completed', url: d.url, status: d.statusCode, type: d.type, tabId: d.tabId });
const onFail = (d) => globalThis.net.push({ kind: 'failed', url: d.url, error: d.error, type: d.type, tabId: d.tabId });
function listen() {
  chrome.webRequest.onCompleted.removeListener(onDone);
  chrome.webRequest.onErrorOccurred.removeListener(onFail);
  chrome.webRequest.onCompleted.addListener(onDone, filter);
  chrome.webRequest.onErrorOccurred.addListener(onFail, filter);
}
listen();
