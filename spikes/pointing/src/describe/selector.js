import { scrub } from './redact.js';

export const TEST_IDS = ['data-testid', 'data-test-id', 'data-test', 'data-cy', 'data-qa'];
const ATTRIBUTES = [...TEST_IDS, 'id', 'name', 'aria-label', 'href', 'title', 'alt', 'role', 'type'];

/** A path that starts here survives a change elsewhere on the page. */
const STEADY = new Set(['main', 'nav', 'aside', 'form', 'table', 'dialog', 'body']);

/** Generated ids change on every build or render, so they are worse than no id. */
const generated = (v) => /\d{4,}|[:«»]|^(ember|react|radix|headlessui|mui)|(?=.*\d)(?=.*[a-z])[a-z0-9]{8,}$/i.test(v);
const usable = (attr, v) => v && v.length <= 40 && scrub(v) === v && !(attr === 'id' && generated(v)) && !/[?#]./.test(attr === 'href' ? v : '');

function own(el) {
  const tag = CSS.escape(el.localName);
  const found = [];
  for (const attr of ATTRIBUTES) {
    const v = el.getAttribute(attr);
    if (!usable(attr, v)) continue;
    found.push(attr === 'id' ? `#${CSS.escape(v)}` : `${TEST_IDS.includes(attr) ? '' : tag}[${attr}="${CSS.escape(v)}"]`);
  }
  return found;
}

function nth(el) {
  const same = [...(el.parentNode?.children ?? [])].filter((s) => s.localName === el.localName);
  const tag = CSS.escape(el.localName);
  return same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(el) + 1})` : tag;
}

function within(root, el) {
  const unique = (s) => root.querySelectorAll(s).length === 1;
  for (const s of own(el)) if (unique(s)) return s;
  let path = nth(el);
  for (let at = el.parentElement; at; at = at.parentElement) {
    const anchor = [...own(at), ...(STEADY.has(at.localName) ? [at.localName] : [])].find(unique);
    if (anchor && unique(`${anchor} ${path}`)) return `${anchor} ${path}`;
    path = `${nth(at)} > ${path}`;
  }
  return path;
}

/** Shortest unique path. `>>>` marks a step into a shadow root. */
export function selectorOf(el) {
  const root = el.getRootNode();
  const here = within(root, el);
  return root instanceof ShadowRoot ? `${selectorOf(root.host)} >>> ${here}` : here;
}
