import { childrenOf, isRendered, rectOf } from '../dom.js';
import { isButtonInput, isControl, isSensitive } from './redact.js';
import { segments } from './text.js';

function* elements(root) {
  for (const child of childrenOf(root)) {
    if (!(child instanceof Element)) continue;
    yield child;
    yield* elements(child);
  }
}

function secretTextRects(root) {
  const rects = [];
  for (const s of segments(root, { limit: 20000 })) {
    if (!s.masked) continue;
    const range = document.createRange();
    range.selectNodeContents(s.node);
    for (const r of range.getClientRects()) rects.push({ x: r.x, y: r.y, w: r.width, h: r.height });
  }
  return rects;
}

/** Chrome has no way to ask which frame an <iframe> is. The child's own script passes this key to the worker. */
function callFrame(el) {
  const key = crypto.randomUUID();
  el.contentWindow?.postMessage({ explorooFrame: key }, '*');
  return key;
}

function frameOf(el) {
  const r = rectOf(el);
  const style = getComputedStyle(el);
  const scale = el.offsetWidth ? r.w / el.offsetWidth : 1;
  return {
    key: callFrame(el),
    rect: r,
    scale,
    x: r.x + (el.clientLeft + parseFloat(style.paddingLeft)) * scale,
    y: r.y + (el.clientTop + parseFloat(style.paddingTop)) * scale,
  };
}

/** Everything a screenshot has to have painted over, in this frame's coordinates. */
export function sensitiveAreas(skip) {
  const out = { sensitive: [], inputs: [], frames: [], width: innerWidth, origin: location.origin };
  for (const el of elements(document.documentElement)) {
    if (el === skip || !isRendered(el)) continue;
    if (el.matches('iframe,frame')) out.frames.push(frameOf(el));
    else if (isControl(el) && !isButtonInput(el)) out[isSensitive(el) ? 'sensitive' : 'inputs'].push(rectOf(el));
    else if (el.localName === 'object' || el.localName === 'embed') out.sensitive.push(rectOf(el));
  }
  out.sensitive.push(...secretTextRects(document.body ?? document.documentElement));
  return out;
}
