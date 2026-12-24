/** The state of an element in short words. */
import { fillOf, isControl, isTick, isValueField } from "../redact/fields.js";

const ARIA = ["checked", "expanded", "selected", "pressed", "invalid", "busy"];
const NATIVE: [string, string][] = [
  [":disabled,[aria-disabled=true]", "disabled"],
  ["[aria-current]:not([aria-current=false])", "current"],
  [":required,[aria-required=true]", "required"],
  [
    "input:read-only:not([type=checkbox],[type=radio],[type=button],[type=submit]),textarea:read-only",
    "read only",
  ],
  ["input:user-invalid,select:user-invalid,textarea:user-invalid", "invalid"],
  [":focus", "focused"],
];

function isCutOff(element: Element): boolean {
  return [element, ...element.querySelectorAll("*")].slice(0, 20).some((part) => {
    if (isControl(part) || part.clientWidth === 0 || part.scrollWidth <= part.clientWidth + 1) return false;
    return ["hidden", "clip"].includes(getComputedStyle(part).overflowX);
  });
}

function ariaState(element: Element, name: string): string {
  const value = element.getAttribute(`aria-${name}`);
  if (!value) return "";
  if (value === "true") return name;
  return value === "false" ? `not ${name}` : `${name} ${value.slice(0, 12)}`;
}

export function stateOf(element: Element): string[] {
  const words = NATIVE.filter(([selector]) => element.matches(selector)).map(([, word]) => word);
  if (isTick(element)) words.push(element.checked ? "checked" : "not checked");
  else if (isValueField(element)) words.push(fillOf(element));
  words.push(...ARIA.map((name) => ariaState(element, name)));
  if (isCutOff(element)) words.push("text is cut off");
  return [...new Set(words)].filter(Boolean).slice(0, 12);
}
