// Reading the page across shadow boundaries. No page script can observe any of this.
export const INTERACTIVE =
  'button,a[href],input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=switch],[role=radio],[role=menuitem],[role=option],[contenteditable=""],[contenteditable=true]';

/** Also opens the page's own closed roots. chrome.dom exists only for extensions. */
export function shadowOf(el) {
  if (!(el instanceof HTMLElement)) return null;
  return el.shadowRoot ?? globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el) ?? null;
}

export function parentOf(el) {
  if (el.assignedSlot) return el.assignedSlot;
  const parent = el.parentNode;
  return parent instanceof ShadowRoot ? parent.host : parent instanceof Element ? parent : null;
}

export function closest(el, selector) {
  for (let at = el; at; at = parentOf(at)) if (at.matches(selector)) return at;
  return null;
}

/** Children as rendered: shadow content, slotted nodes, then light children. */
export function childrenOf(node) {
  if (node instanceof HTMLSlotElement) {
    const assigned = node.assignedNodes({ flatten: true });
    if (assigned.length) return assigned;
  }
  return (node instanceof Element && shadowOf(node)?.childNodes) || node.childNodes;
}

export const isRendered = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });

export function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}

const BOXED = 'button,input,select,textarea,img,svg,canvas,video,iframe,a,label';

/** Where the words are. A paragraph is as wide as its column, but a pen circles the text. */
export function inkOf(el) {
  const box = rectOf(el);
  if (el.matches(BOXED) || ![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim())) return box;
  const range = document.createRange();
  range.selectNodeContents(el);
  const r = range.getBoundingClientRect();
  const x = Math.max(box.x, r.x);
  const y = Math.max(box.y, r.y);
  const w = Math.min(box.x + box.w, r.right) - x;
  const h = Math.min(box.y + box.h, r.bottom) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : box;
}

export const contains = (r, x, y) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;

export const clean = (text) => text.replace(/\s+/g, ' ').trim();

export function cut(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
