import { closest, contains, INTERACTIVE, isRendered, rectOf, shadowOf } from '../dom.js';

const PAINTS = 'canvas,img,video,iframe,svg,object,embed';

/** An empty, unpainted sheet over most of the screen. The tester cannot see it, so it is never what they mean. */
function isVeil(el) {
  if (el.childElementCount || el.matches(PAINTS) || el.textContent.trim()) return false;
  const r = rectOf(el);
  if (r.w < innerWidth * 0.8 || r.h < innerHeight * 0.8) return false;
  const s = getComputedStyle(el);
  const clear = s.backgroundColor === 'transparent' || /, 0\)$/.test(s.backgroundColor);
  return Number(s.opacity) < 0.05 || (clear && s.backgroundImage === 'none');
}

/** For pages that switch pointer events off: the smallest rendered box under the point, last one on a tie. */
function byGeometry(root, x, y) {
  let best = null;
  let area = Infinity;
  const visit = (node) => {
    for (const el of node.children) {
      const inner = shadowOf(el);
      const r = rectOf(el);
      if (r.w && r.h && contains(r, x, y) && r.w * r.h <= area && isRendered(el)) {
        best = el;
        area = r.w * r.h;
      }
      if (inner) visit(inner);
      visit(el);
    }
  };
  visit(root);
  return best;
}

function topmost(root, x, y, skip) {
  const first = root.elementFromPoint(x, y);
  if (!first || (first !== skip && !isVeil(first))) return first;
  return root.elementsFromPoint(x, y).find((e) => e !== skip && e.getRootNode() === root && !isVeil(e)) ?? null;
}

/** Disabled buttons often have pointer-events: none and would otherwise be reported as their parent. */
function disabledChild(el, x, y) {
  if (el.childElementCount > 60) return null;
  for (const child of el.children) {
    if (contains(rectOf(child), x, y) && getComputedStyle(child).pointerEvents === 'none' && child.matches(INTERACTIVE)) return child;
  }
  return null;
}

/** People point at a button, not at the icon path inside it. */
function meant(el) {
  const control = closest(el, INTERACTIVE);
  if (control && rectOf(control).h <= 96) return control;
  const svg = el instanceof SVGElement ? (el.ownerSVGElement ?? el) : null;
  return svg && rectOf(svg).w <= 48 ? svg : el;
}

export function elementAt(x, y, skip) {
  let root = document;
  let el = null;
  for (;;) {
    const hit = topmost(root, x, y, skip);
    if (!hit || hit === el || (root !== document && hit.getRootNode() !== root)) break;
    el = hit;
    const inner = shadowOf(el);
    if (!inner) break;
    root = inner;
  }
  const modal = document.querySelector('dialog:modal');
  const behindModal = modal && (!el || (el === modal && !contains(rectOf(modal), x, y)));
  if (!el || el === document.documentElement || el === document.body || behindModal) {
    const off = [document.documentElement, document.body].some((e) => e && getComputedStyle(e).pointerEvents === 'none');
    el = (off || modal) && document.body ? byGeometry(document.body, x, y) : null;
  }
  return el && meant(disabledChild(el, x, y) ?? el);
}
