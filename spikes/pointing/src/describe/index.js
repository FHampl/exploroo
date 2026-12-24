import { rectOf } from '../dom.js';
import { contextOf } from './context.js';
import { nameOf } from './name.js';
import { scrub } from './redact.js';
import { roleOf } from './role.js';
import { selectorOf } from './selector.js';
import { stateOf } from './state.js';
import { visibleText } from './text.js';

const round = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });

/** Icon-only controls without a name still say something in their markup. It is a hint, not a name. */
function iconHint(el) {
  const icon = el.matches('svg,img,i') ? el : el.querySelector('svg,img,i');
  if (!icon) return '';
  const use = icon.querySelector('use')?.getAttribute('href');
  const file = icon.getAttribute('src')?.startsWith('data:') ? '' : icon.getAttribute('src')?.split(/[?#]/)[0].split('/').pop();
  return scrub(use ?? file ?? icon.getAttribute('class') ?? '').slice(0, 40);
}

export function shortLabel(el) {
  const role = roleOf(el);
  const name = nameOf(el, role).name || visibleText(el, 40);
  const plain = role === 'generic' || role === 'paragraph';
  if (plain && !visibleText(el, 40, { own: true })) return 'area';
  return `${plain ? 'text' : role}${name ? ` · ${name.slice(0, 40)}` : ''}`;
}

/** @param point where in the element the tester pointed, for canvases and images. */
export function describe(el, point) {
  const role = roleOf(el);
  const { name, from } = nameOf(el, role);
  const text = visibleText(el, 120);
  const rect = rectOf(el);
  const out = { role, name, nameFrom: from, text: text === name ? '' : text, selector: selectorOf(el), state: stateOf(el) };
  if (!name && !text) {
    out.icon = iconHint(el);
    const alike = [...(el.parentNode?.children ?? [])].filter((s) => s.localName === el.localName);
    if (alike.length > 1) out.order = `${alike.indexOf(el) + 1} of ${alike.length}`;
  }
  if (point && el.matches('canvas,img,svg,video')) {
    out.point = { x: Math.round((100 * (point.x - rect.x)) / rect.w), y: Math.round((100 * (point.y - rect.y)) / rect.h) };
  }
  out.position = round(rect);
  return { ...out, ...contextOf(el) };
}
