import { childrenOf, clean, cut, isRendered, parentOf } from '../dom.js';
import { isButtonInput, isControl, MASK, saysSecret, scrub } from './redact.js';

const SKIP = 'script,style,noscript,template,head,title,iframe,object,canvas,video,audio';

/** The text just before an element, so that a code next to the words "Recovery code" is known to be one. */
function labelBefore(el) {
  for (let at = el, up = 0; at && up < 3; at = parentOf(at), up += 1) {
    for (let s = at.previousSibling; s; s = s.previousSibling) {
      if (s instanceof Element && (s.matches(SKIP) || isControl(s))) continue;
      const text = clean(s.textContent ?? '');
      if (text) return text.slice(-60);
    }
  }
  return '';
}

/** Visible text pieces in reading order. Never enters a field, so a typed value cannot leak. */
export function* segments(root, { limit = 400, own = false } = {}) {
  let left = limit;
  let previous = root instanceof Element ? labelBefore(root) : '';
  function* walk(node) {
    for (const child of childrenOf(node)) {
      if (left <= 0) return;
      if (child.nodeType === Node.TEXT_NODE) {
        const raw = clean(child.data);
        if (!raw) continue;
        left -= 1;
        const secretValue = saysSecret(previous) && previous.length < 50 && /\d/.test(raw) && raw.length >= 3;
        const text = secretValue ? MASK : scrub(raw);
        yield { node: child, text, masked: text !== raw };
        previous = raw;
      } else if (child instanceof Element && !own && !child.matches(SKIP)) {
        if (!isRendered(child) && getComputedStyle(child).display !== 'contents') continue;
        if (isButtonInput(child)) yield { node: child, text: scrub(child.value), masked: false };
        else if (isControl(child)) continue;
        else yield* walk(child);
      }
    }
  }
  if (root instanceof Element && isControl(root) && !isButtonInput(root)) return;
  yield* walk(root);
}

export function visibleText(root, max = 120, options) {
  const parts = [];
  let size = 0;
  for (const s of segments(root, options)) {
    parts.push(s.text);
    size += s.text.length + 1;
    if (size > max * 2) break;
  }
  return cut(scrub(clean(parts.join(' '))), max);
}
