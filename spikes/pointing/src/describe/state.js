import { isButtonInput, isControl, isSensitive } from './redact.js';

const ARIA = ['checked', 'expanded', 'selected', 'pressed', 'invalid', 'busy'];

function isCutOff(el) {
  for (const at of [el, ...el.querySelectorAll('*')].slice(0, 20)) {
    if (isControl(at)) continue;
    const style = getComputedStyle(at);
    if (style.overflowX !== 'visible' && at.scrollWidth > at.clientWidth + 1 && at.clientWidth && style.overflowX !== 'auto' && style.overflowX !== 'scroll') return true;
  }
  return false;
}

/** Short words only. A field says whether it is filled, never with what. */
export function stateOf(el) {
  const out = [];
  if (el.matches(':disabled,[aria-disabled=true]')) out.push('disabled');
  if (el.matches('input[type=checkbox],input[type=radio]')) out.push(el.checked ? 'checked' : 'not checked');
  for (const key of ARIA) {
    const v = el.getAttribute(`aria-${key}`);
    if (v) out.push(v === 'true' ? key : v === 'false' ? `not ${key}` : `${key}=${v.slice(0, 12)}`);
  }
  if (el.getAttribute('aria-current')) out.push('current');
  if (el.matches(':required,[aria-required=true]')) out.push('required');
  if (el.readOnly) out.push('read only');
  if (el.matches('input:user-invalid,select:user-invalid,textarea:user-invalid')) out.push('invalid');
  if (el.matches(':focus')) out.push('focused');
  if (isControl(el) && !isButtonInput(el) && !el.matches('[type=checkbox],[type=radio]')) {
    out.push(isSensitive(el) ? 'sensitive field' : (el.value ?? el.textContent) ? 'filled, value not read' : 'empty');
  }
  if (isCutOff(el)) out.push('text is cut off');
  return out;
}
