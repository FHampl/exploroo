/** Everything more there is to say about one marked element, sent only when the AI asks. */
import type { Target } from "@exploroo/protocol";
import { bareAddress, safeText } from "../redact/scrub.js";
import { describe } from "./target.js";
import { visibleText } from "./text.js";

const ADDRESSES = new Set(["href", "src", "action", "formaction", "poster"]);
/** `value` and handlers hold what the person typed or code, and neither helps to find the element. */
const NEVER = /^(?:value|style|srcset|srcdoc|nonce|on.*)$/;
const STYLES = [
  "display",
  "position",
  "width",
  "height",
  "margin",
  "padding",
  "color",
  "background-color",
  "border",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "text-align",
  "white-space",
  "overflow",
  "text-overflow",
  "opacity",
  "z-index",
  "cursor",
];

function attributesOf(element: Element): Record<string, string> {
  const found: Record<string, string> = {};
  for (const { name, value } of Array.from(element.attributes).slice(0, 40)) {
    if (NEVER.test(name)) continue;
    // A name beside a value can give it away, as in `data-token="…"`.
    const safe = ADDRESSES.has(name)
      ? bareAddress(value)
      : safeText(`${name}=${value}`, 300).slice(name.length + 1);
    found[safeText(name, 100)] = safe.slice(0, 300);
  }
  return found;
}

function stylesOf(element: Element): Record<string, string> {
  const computed = getComputedStyle(element);
  return Object.fromEntries(STYLES.map((name) => [name, computed.getPropertyValue(name).slice(0, 300)]));
}

export function detailsOf(element: Element): Target {
  const text = visibleText(element, 300);
  const attributes = { ...attributesOf(element), ...(text ? { "(text)": text } : {}) };
  return { ...describe(element), attributes, styles: stylesOf(element) };
}
