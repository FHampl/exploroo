import { closest, clean, parentOf } from '../dom.js';
import { nameOf } from './name.js';
import { LANDMARKS, roleOf } from './role.js';
import { TEST_IDS } from './selector.js';
import { segments, visibleText } from './text.js';

const HEADINGS = 'h1,h2,h3,h4,h5,h6,[role=heading]';

/** The heading a reader would say this sits under: the last one before it, going outwards. */
function headingOf(el) {
  for (let at = el; at; at = parentOf(at)) {
    if (at !== el && at.matches(HEADINGS)) return visibleText(at, 60);
    for (let s = at.previousElementSibling; s; s = s.previousElementSibling) {
      const all = s.matches(HEADINGS) ? [s] : s.querySelectorAll(HEADINGS);
      if (all.length) return visibleText(all[all.length - 1], 60);
    }
  }
  return '';
}

function landmarkOf(el) {
  for (let at = parentOf(el); at; at = parentOf(at)) {
    const role = roleOf(at);
    if (LANDMARKS.includes(role) || role === 'dialog') return clean(`${role} ${nameOf(at, role).name}`);
  }
  return '';
}

function componentOf(el) {
  for (let at = el; at; at = parentOf(at)) {
    const attr = TEST_IDS.find((a) => at.hasAttribute(a));
    if (attr) return at.getAttribute(attr);
    if (at.localName.includes('-')) return `<${at.localName}>`;
  }
  return '';
}

function cellOf(el) {
  const cell = closest(el, 'td,th,[role=cell],[role=gridcell]');
  const row = cell && closest(cell, 'tr,[role=row]');
  if (!row) return {};
  const cells = [...row.children];
  const before = cells.slice(0, cells.indexOf(cell)).reduce((n, c) => n + (c.colSpan ?? 1), 0);
  let column = 0;
  const head = closest(row, 'table')?.tHead?.rows;
  const header = [...(head?.[head.length - 1]?.cells ?? [])].find((c) => (column += c.colSpan) > before);
  const first = cells.find((c) => c !== cell && visibleText(c, 40));
  return { row: first ? visibleText(first, 50) : '', column: header ? visibleText(header, 40) : '' };
}

/** Text just before and after, from the smallest ancestor that says more than the element does. */
function neighbours(el) {
  const own = new Set([...segments(el)].map((s) => s.node));
  for (let at = parentOf(el), up = 0; at && up < 6; at = parentOf(at), up += 1) {
    const all = [...segments(at, { limit: 60 })];
    const others = all.filter((s) => !own.has(s.node));
    if (!others.length) continue;
    const isBefore = (s) => el.compareDocumentPosition(s.node) & Node.DOCUMENT_POSITION_PRECEDING;
    const before = others.filter(isBefore).slice(-2).map((s) => s.text).join(' | ');
    const after = others.filter((s) => !isBefore(s)).slice(0, 2).map((s) => s.text).join(' | ');
    return { before: before.slice(-70), after: after.slice(0, 70) };
  }
  return {};
}

export function contextOf(el) {
  return { heading: headingOf(el), landmark: landmarkOf(el), component: componentOf(el), ...cellOf(el), ...neighbours(el) };
}
