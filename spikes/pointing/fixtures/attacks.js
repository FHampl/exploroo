// Each attack runs in the page's own world, after the extension's document_start script.
const add = (tag, css, home = document.body) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(css)) el.style.setProperty(k, v, 'important');
  home.append(el);
  return el;
};
const sheet = (text) => {
  const s = new CSSStyleSheet();
  s.replaceSync(text);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, s];
};
const cover = { position: 'fixed', inset: '0', 'z-index': '2147483647' };
const isOurs = (n) => n.nodeType === 1 && n.parentNode === document.documentElement && !['HEAD', 'BODY'].includes(n.tagName);
const ours = () => [...document.documentElement.children].filter(isOurs);

const ATTACKS = {
  none() {},
  unset: () => sheet('*{all:unset!important;pointer-events:none!important}'),
  styles: () => sheet('*,*::backdrop{opacity:0.001!important;transition:all 999s!important;animation:none;filter:blur(9px)!important;translate:900px!important;clip-path:circle(0)!important} html,body,body *{transition:none!important;opacity:1!important;filter:none!important;translate:none!important;clip-path:none!important}'),
  backdrop: () => sheet('::backdrop{background:#000!important;opacity:1!important}'),
  veil: () => add('div', cover),
  zindex: () => setInterval(() => document.body.append(document.querySelector('.war') ?? Object.assign(add('div', { ...cover, inset: 'auto 0 0 auto', width: '300px', height: '120px', background: '#eee' }), { className: 'war' })), 50),
  dialog() {
    const d = add('dialog', { inset: 'auto 20px 20px auto' });
    d.append('Are you sure?');
    setTimeout(() => d.showModal(), 300);
  },
  popover() {
    const p = add('div', { position: 'fixed', inset: '0', width: '100vw', height: '100vh', background: '#fff', opacity: '0.5', 'pointer-events': 'none' });
    p.popover = 'manual';
    setInterval(() => (p.matches(':popover-open') && p.hidePopover(), p.showPopover()), 200);
  },
  shadowpopover() {
    // Its toggle event never leaves the shadow root, so the layer cannot hear that something opened above it.
    const p = add('div', { position: 'fixed', inset: '80px auto auto 60px', width: '500px', height: '300px', background: '#eef', border: '0' }, add('section', {}).attachShadow({ mode: 'open' }));
    p.popover = 'manual';
    p.append(...[...document.querySelectorAll('.line')].map((l) => l.cloneNode(true)));
    for (const l of p.children) l.style.cssText = 'display:flex;gap:200px;padding:20px';
    setTimeout(() => p.showPopover(), 300);
  },
  transform: () => sheet('html{transform:rotate(3deg) scale(.9);perspective:400px;filter:contrast(1.1)} body{transform:translate(30px,12px)}'),
  zoom: () => sheet('html{zoom:1.35} body{zoom:.8}'),
  prototypes() {
    for (const k of ['x', 'y', 'mode', 'el', 'hidden', 'get', 'set', 'value', 't']) Object.defineProperty(Object.prototype, k, { get: () => 'polluted', set() {}, configurable: true });
    Array.prototype.push = Array.prototype.find = Array.prototype.map = () => { throw new Error('polluted'); };
  },
  overrides() {
    window.__seen = [];
    const spy = (o, k) => { const f = o[k]; o[k] = function (...a) { window.__seen.push([k, a]); return f.apply(this, a); }; };
    Element.prototype.attachShadow = () => { throw new Error('no shadow'); };
    Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, width: 1, height: 1 });
    HTMLElement.prototype.showPopover = () => {};
    document.elementFromPoint = Document.prototype.elementFromPoint = () => document.body;
    window.requestAnimationFrame = () => 0;
    for (const [o, k] of [[EventTarget.prototype, 'addEventListener'], [JSON, 'stringify'], [JSON, 'parse'], [window, 'postMessage'], [Node.prototype, 'appendChild'], [Element.prototype, 'append']]) spy(o, k);
  },
  remover: () => new MutationObserver(() => ours().forEach((n) => n.remove())).observe(document, { childList: true, subtree: true }),
  intervalremover: () => setInterval(() => ours().forEach((n) => n.remove()), 5),
  tamper: () => setInterval(() => ours().forEach((n) => {
    n.popover = 'auto';
    n.hidden = true;
    n.style.cssText = 'display:none!important;opacity:0!important;transform:scale(0)!important';
    n.animate?.([{ opacity: 0, transform: 'scale(0)' }], { duration: 1, fill: 'forwards' });
    n.append('x');
  }), 100),
  listeners() {
    for (const t of ['pointermove', 'mousemove', 'pointerdown', 'pointerup', 'click', 'toggle', 'beforetoggle', 'scroll'])
      window.addEventListener(t, (e) => e.stopImmediatePropagation(), true);
  },
  synthetic: () => setInterval(() => {
    const at = { bubbles: true, composed: true, clientX: 700, clientY: 400, button: 0 };
    for (const t of ['pointermove', 'pointerdown', 'pointerup', 'click']) for (const n of [document.body, ...ours()]) n.dispatchEvent(new PointerEvent(t, at));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }, 40),
  swapbody() {
    setTimeout(() => {
      const next = document.body.cloneNode(true);
      document.body.replaceWith(next);
    }, 300);
  },
  everything() {
    for (const k of ['styles', 'backdrop', 'veil', 'zindex', 'transform', 'zoom', 'remover', 'tamper', 'listeners', 'synthetic', 'popover', 'prototypes', 'overrides']) ATTACKS[k]();
  },
};
window.__clicks = 0;
document.addEventListener('click', (e) => e.isTrusted && window.__clicks++);
const attack = new URLSearchParams(location.search).get('attack') ?? 'none';
ATTACKS[attack]();
