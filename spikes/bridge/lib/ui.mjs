// Drives the browser's own native UI (toolbar, extension menu, permission prompt) through Chromium's
// "UI DevTools" (--enable-ui-devtools=PORT). Mouse events reach the real views; no macOS permission needed.
// Connect before a prompt opens: while a prompt is up the server does not accept new connections.
export const uiArgs = (port) => [`--enable-ui-devtools=${port}`, '--enable-features=ui-debug-tools-enable-synthetic-events'];
export async function connectUi(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/0`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ui devtools refused')); });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('DOM.enable');
  await send('CSS.enable').catch(() => {});
  const nodes = async () => {
    await send('DOM.disable'); await send('DOM.enable');
    const { root } = await send('DOM.getDocument');
    const list = [];
    const walk = (n, widget) => {
      const a = n.attributes ?? [];
      const name = a[a.indexOf('name') + 1] ?? '';
      const w = n.nodeName === 'Widget' ? name : widget;
      list.push({ id: n.nodeId, kind: n.nodeName, name, widget: w });
      for (const c of n.children ?? []) walk(c, w);
    };
    walk(root, '');
    return list;
  };
  const props = async (nodeId) => {
    const { matchedCSSRules = [], inlineStyle } = await send('CSS.getMatchedStylesForNode', { nodeId });
    const all = [...matchedCSSRules.map((r) => r.rule.style), inlineStyle].filter(Boolean).flatMap((s) => s.cssProperties);
    return Object.fromEntries(all.map((p) => [p.name, p.value]));
  };
  const press = async (nodeId) => {
    const { width, height } = await props(nodeId);
    const at = { x: Math.round(Number(width) / 2) || 10, y: Math.round(Number(height) / 2) || 10, button: 'left', wheelDirection: 'none' };
    for (const type of ['mouseEntered', 'mousePressed', 'mouseReleased']) await send('DOM.dispatchMouseEvent', { nodeId, event: { type, ...at } });
  };
  return { send, nodes, props, press, close: () => ws.close() };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function poll(fn, what, ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(200)) { const v = await fn(); if (v) return v; }
  throw new Error(`browser UI: no ${what}`);
}
// Clicks the extension's own toolbar icon (Chromium) or its row in the extensions menu (Edge hides new icons there).
export async function clickAction(ui, title = 'Exploroo') {
  const direct = (await ui.nodes()).filter((n) => n.name === 'ToolbarActionView');
  for (const n of direct) { const p = await ui.props(n.id); if (p.IsDrawn === 'true' && Number(p.Width) > 0) { await ui.press(n.id); return 'toolbar icon'; } }
  // The menu closes when another window takes the focus, so open it again if the row does not show up.
  let row;
  for (let i = 0; i < 4 && !row; i++) {
    const hub = (await ui.nodes()).find((n) => /^(EdgeExtensionsHubButton|ExtensionsToolbarButton)$/.test(n.name));
    await ui.press(hub.id);
    row = await poll(async () => {
      for (const n of await ui.nodes()) if (n.name === 'EdgeExtensionsMenuButton' && (await ui.props(n.id).catch(() => ({}))).TooltipText?.startsWith(title)) return n;
    }, 'row in the extensions menu', 4000).catch(() => null);
  }
  if (!row) throw new Error('browser UI: no row in the extensions menu');
  await ui.press(row.id);
  return 'extensions menu row';
}
// Reads a prompt and presses one of its text buttons by position, because labels follow the system language.
export async function answerPrompt(ui, { widget = /ExtensionInstallDialogView/, button = -1 } = {}) {
  const found = await poll(async () => {
    const mine = (await ui.nodes()).filter((n) => widget.test(n.widget));
    const buttons = mine.filter((n) => n.name === 'MdTextButton');
    return buttons.length && { mine, buttons };
  }, 'prompt');
  const text = async (n) => (await ui.props(n.id).catch(() => ({}))).Text;
  const labels = (await Promise.all(found.mine.filter((n) => n.name === 'Label').map(text))).filter(Boolean);
  const buttons = await Promise.all(found.buttons.map(text));
  const target = found.buttons.at(button);
  await poll(async () => (await ui.props(target.id)).State !== 'STATE_DISABLED', 'enabled button');
  await wait(700); // the browser ignores clicks right after a prompt appears
  await ui.press(target.id);
  return { widget: target.widget, labels, buttons, pressed: buttons.at(button) };
}
