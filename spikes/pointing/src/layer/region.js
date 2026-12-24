import { childrenOf, contains, isRendered, INTERACTIVE, parentOf, rectOf } from '../dom.js';
import { shortLabel } from '../describe/index.js';

export function boundsOf(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The smallest element that holds the whole drawn region. The region is stored relative to it. */
export function anchorOf(el, box) {
  for (let at = el; at; at = parentOf(at)) {
    const r = rectOf(at);
    if (contains(r, box.x, box.y) && contains(r, box.x + box.w, box.y + box.h)) return at;
  }
  return document.documentElement;
}

export function relative(box, r) {
  return [(box.x - r.x) / r.w, (box.y - r.y) / r.h, box.w / r.w, box.h / r.h];
}

/** Names of the controls and texts whose centre lies in the region, in reading order. */
export function inside(anchor, box, max = 8) {
  const out = [];
  const visit = (node) => {
    for (const el of childrenOf(node)) {
      if (out.length >= max) return;
      if (!(el instanceof Element) || !isRendered(el)) continue;
      const r = rectOf(el);
      const leaf = el.matches(INTERACTIVE) || el.matches('img,canvas,svg') || [...el.childNodes].some((c) => c.nodeType === 3 && c.data.trim());
      if (leaf && contains(box, r.x + r.w / 2, r.y + r.h / 2)) out.push(shortLabel(el));
      else visit(el);
    }
  };
  visit(anchor);
  return out;
}
