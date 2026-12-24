import { clean, cut } from '../dom.js';
import { isButtonInput, isControl, scrub } from './redact.js';
import { roleOf } from './role.js';
import { visibleText } from './text.js';

const FROM_CONTENT = new Set([
  'button', 'cell', 'checkbox', 'columnheader', 'gridcell', 'heading', 'link', 'menuitem', 'menuitemcheckbox',
  'menuitemradio', 'option', 'radio', 'rowheader', 'switch', 'tab', 'tooltip', 'treeitem',
]);
const CHILD_CAPTION = { fieldset: 'legend', figure: 'figcaption', table: 'caption', svg: 'title' };

/** Text of a subtree for naming: visible text plus the names of images and labelled children. */
function contentName(el) {
  const parts = [visibleText(el, 160)];
  for (const child of el.querySelectorAll('img[alt],svg,[aria-label]')) {
    if (isControl(child) || child.closest('[aria-hidden=true]')) continue;
    const own = child.getAttribute('aria-label') ?? child.getAttribute('alt') ?? child.querySelector('title')?.textContent;
    if (own) parts.push(own);
  }
  return parts.join(' ');
}

function byIds(el) {
  const root = el.getRootNode();
  const ids = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map((id) => root.getElementById?.(id)).filter(Boolean).map((t) => t.getAttribute('aria-label') ?? contentName(t)).join(' ');
}

function native(el) {
  if (el.labels?.length) return [...el.labels].map((l) => contentName(l)).join(' ');
  if (isButtonInput(el)) return el.value || { submit: 'Submit', reset: 'Reset' }[el.type] || '';
  if (el.matches('img,area,input[type=image]')) return el.getAttribute('alt');
  const caption = CHILD_CAPTION[el.localName];
  return caption ? el.querySelector(`:scope > ${caption}`)?.textContent : '';
}

/**
 * Accessible name, in the order of the W3C accname steps, with one deliberate difference:
 * the value of a field inside a label is never used, because values stay in the page.
 */
export function nameOf(el, role = roleOf(el)) {
  const steps = [
    ['labelledby', () => byIds(el)],
    ['aria-label', () => el.getAttribute('aria-label')],
    ['native', () => native(el)],
    ['content', () => (FROM_CONTENT.has(role) && !isControl(el) ? contentName(el) : '')],
    ['title', () => el.getAttribute('title')],
    ['placeholder', () => el.getAttribute('placeholder')],
  ];
  for (const [from, read] of steps) {
    const text = clean(read() ?? '');
    if (text) return { name: cut(scrub(text), 100), from };
  }
  return { name: '', from: 'none' };
}
