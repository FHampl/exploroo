import { shadowOf } from '../dom.js';

// For !important rules the shadow tree wins over the page, so no page style or animation can beat these.
const HOST_CSS = `
:host{all:initial!important;display:block!important;position:fixed!important;inset:0!important;width:100%!important;
height:100%!important;max-width:none!important;max-height:none!important;margin:0!important;border:0!important;padding:0!important;
background:none!important;overflow:visible!important;pointer-events:none!important;user-select:none!important;opacity:1!important;
visibility:visible!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;
filter:none!important;clip-path:none!important;mask:none!important;mix-blend-mode:normal!important;content-visibility:visible!important;
transition:none!important;animation:none!important;contain:none!important;z-index:2147483647!important;direction:ltr!important}
:host::backdrop{display:none!important}
#ruler{position:absolute;left:0;top:0;width:100px;height:100px;visibility:hidden}
#ruler.probe{width:100vw;height:100vh;visibility:visible;pointer-events:auto}
#stage{position:absolute;left:0;top:0;width:0;height:0;transform-origin:0 0}`;

const FIGHT = { removals: 5, within: 2000 };

/**
 * Keeps one closed shadow root on top of the page.
 * Harbour A: a popover on <html>. Harbour B: the same popover inside a closed root on <body>,
 * where the page's MutationObserver and event listeners cannot see it.
 */
export function createHost(css, onAttach) {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet(); // constructed sheets are not subject to the page's CSP
  sheet.replaceSync(HOST_CSS + css);
  root.adoptedStyleSheets = [sheet];
  const ruler = document.createElement('div');
  ruler.id = 'ruler';
  const stage = document.createElement('div');
  stage.id = 'stage';
  stage.inert = true; // without this, window.find() plus getSelection() reads a closed root's text
  root.append(ruler, stage);

  const removals = [];
  const harbours = new WeakMap();
  let harbour = 'html';
  let running = false;
  let raising = false;

  function harbourInBody() {
    const body = document.body;
    if (!body) return null;
    if (harbours.has(body)) return harbours.get(body);
    if (shadowOf(body)) return null;
    const closed = body.attachShadow({ mode: 'closed' });
    closed.append(document.createElement('slot'));
    harbours.set(body, closed);
    return closed;
  }

  function attach() {
    const home = (harbour === 'body' && harbourInBody()) || document.documentElement;
    if (!home) return;
    if (host.parentNode !== home) home.append(host);
    if (host.getAttribute('popover') !== 'manual') host.setAttribute('popover', 'manual');
    if (!host.matches(':popover-open')) host.showPopover();
    calibrate();
    onAttach();
  }

  function ensure() {
    if (!running) return;
    const lost = !host.isConnected || host.getAttribute('popover') !== 'manual' || !host.matches(':popover-open');
    if (!lost) return;
    const now = performance.now();
    removals.push(now);
    while (now - removals[0] > FIGHT.within) removals.shift();
    if (removals.length > FIGHT.removals) harbour = 'body';
    // Past twice the limit the page wins this round; the next poll tries again. Never spin.
    if (removals.length <= FIGHT.removals * 2) attach();
  }

  /** Undoes zoom, or anything else that would make our pixels differ from the page's client rects. */
  function calibrate() {
    const r = ruler.getBoundingClientRect();
    const k = r.width ? 100 / r.width : 1;
    // `zoom` and not a scale transform: a transform is resampled and leaves the pen lines pale.
    const zoom = Math.abs(k - 1) < 0.001 ? '' : String(k);
    const transform = r.x || r.y ? `translate(${-r.x}px,${-r.y}px)` : '';
    if (stage.style.zoom !== zoom) stage.style.zoom = zoom;
    if (stage.style.transform !== transform) stage.style.transform = transform;
  }

  /** The top layer is ordered by opening time, so opening again means going on top. */
  function raise() {
    if (raising || !running) return;
    raising = true;
    requestAnimationFrame(() => {
      raising = false;
      if (!running || !host.isConnected) return;
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
      calibrate();
    });
  }

  /** Makes the ruler hittable for one synchronous question: is anything drawn above us here? */
  function isCovered(x, y) {
    ruler.className = 'probe';
    const top = document.elementFromPoint(x, y);
    ruler.className = '';
    return top !== null && top !== (harbour === 'body' && host.parentNode instanceof ShadowRoot ? document.body : host);
  }

  const observer = new MutationObserver(ensure);
  const onToggle = (e) => {
    if (e.target === host) ensure();
    else if (e.newState === 'open') raise();
  };

  // Registered at once, not in start(): a page listener added earlier could stop the event.
  addEventListener('toggle', onToggle, true);
  addEventListener('fullscreenchange', raise, true);

  return {
    host,
    root,
    stage,
    calibrate,
    ensure,
    raise,
    isCovered,
    get harbour() {
      return harbour;
    },
    start() {
      running = true;
      attach();
      observer.observe(document, { childList: true });
      observer.observe(document.documentElement, { childList: true });
      observer.observe(host, { attributes: true });
    },
    stop() {
      running = false;
      observer.disconnect();
      host.remove();
    },
  };
}
