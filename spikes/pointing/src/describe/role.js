import { closest } from '../dom.js';

const BY_TAG = {
  article: 'article', aside: 'complementary', button: 'button', canvas: 'canvas', datalist: 'listbox', dd: 'definition',
  details: 'group', dialog: 'dialog', dt: 'term', fieldset: 'group', figure: 'figure', h1: 'heading', h2: 'heading',
  h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading', hr: 'separator', iframe: 'iframe', li: 'listitem', main: 'main',
  menu: 'list', meter: 'meter', nav: 'navigation', ol: 'list', option: 'option', output: 'status', p: 'paragraph',
  progress: 'progressbar', search: 'search', summary: 'button', table: 'table', tbody: 'rowgroup', td: 'cell',
  textarea: 'textbox', tfoot: 'rowgroup', thead: 'rowgroup', tr: 'row', ul: 'list', video: 'video',
};
const BY_INPUT = {
  button: 'button', checkbox: 'checkbox', email: 'textbox', image: 'button', number: 'spinbutton', radio: 'radio',
  range: 'slider', reset: 'button', search: 'searchbox', submit: 'button', tel: 'textbox', text: 'textbox', url: 'textbox',
};
const KNOWN = new Set([
  ...Object.values(BY_TAG), 'alert', 'alertdialog', 'application', 'banner', 'checkbox', 'columnheader', 'combobox',
  'contentinfo', 'document', 'feed', 'form', 'grid', 'gridcell', 'img', 'link', 'listbox', 'log', 'marquee', 'menu', 'menubar',
  'menuitem', 'menuitemcheckbox', 'menuitemradio', 'none', 'note', 'presentation', 'radio', 'radiogroup', 'region', 'rowheader',
  'scrollbar', 'searchbox', 'slider', 'spinbutton', 'switch', 'tab', 'tablist', 'tabpanel', 'textbox', 'timer', 'toolbar',
  'tooltip', 'tree', 'treegrid', 'treeitem',
]);
export const LANDMARKS = ['banner', 'complementary', 'contentinfo', 'form', 'main', 'navigation', 'region', 'search'];

const named = (el) => el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') || el.hasAttribute('title');
const pageLevel = (el) => !closest(el, 'article,aside,main,nav,section');

export function roleOf(el) {
  const explicit = (el.getAttribute('role') ?? '').toLowerCase().split(/\s+/).find((r) => KNOWN.has(r));
  if (explicit) return explicit;
  const tag = el.localName;
  if (tag === 'a' || tag === 'area') return el.hasAttribute('href') ? 'link' : 'generic';
  if (tag === 'img') return el.getAttribute('alt') === '' && !named(el) ? 'none' : 'img';
  if (tag === 'svg') return 'img';
  if (tag === 'input') return el.type === 'password' ? 'password field' : el.list ? 'combobox' : (BY_INPUT[el.type] ?? 'textbox');
  if (tag === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
  if (tag === 'th') return el.scope === 'row' || (!el.scope && el.closest('tbody')) ? 'rowheader' : 'columnheader';
  if (tag === 'header') return pageLevel(el) ? 'banner' : 'generic';
  if (tag === 'footer') return pageLevel(el) ? 'contentinfo' : 'generic';
  if (tag === 'section') return named(el) ? 'region' : 'generic';
  if (tag === 'form') return named(el) ? 'form' : 'generic';
  if (el instanceof HTMLElement && el.isContentEditable && el.hasAttribute('contenteditable')) return 'textbox';
  return BY_TAG[tag] ?? 'generic';
}
