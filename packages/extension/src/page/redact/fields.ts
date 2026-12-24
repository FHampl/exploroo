/** Which fields hold secrets, and what may be said about the value of the others. */
import { safeText, saysSecret } from "./scrub.js";

const AUTOCOMPLETE = /\b(?:cc-[a-z-]+|current-password|new-password|one-time-code)\b/i;
const HINTS = ["name", "id", "placeholder", "aria-label", "title", "data-testid"];

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const isField = (element: Element): element is Field => element.matches("input,textarea,select");
const isEditable = (element: Element) => element instanceof HTMLElement && element.isContentEditable;

export const isControl = (element: Element) => isField(element) || isEditable(element);

/** Buttons carry their label in `value`. Every other value belongs to the person. */
export const isButtonInput = (element: Element): element is HTMLInputElement =>
  element.matches("input[type=button],input[type=submit],input[type=reset]");

export const isValueField = (element: Element) => isControl(element) && !isButtonInput(element);

export const isTick = (element: Element): element is HTMLInputElement =>
  element.matches("input[type=checkbox],input[type=radio]");

const onceSecret = new WeakSet<Element>();

/** "Show password" turns the field into plain text, so a field stays secret once it was a password. */
const typeWatch = new MutationObserver((changes) => {
  for (const { target, oldValue } of changes)
    if (oldValue === "password" && target instanceof Element) onceSecret.add(target);
});

export function watchPasswords(): () => void {
  typeWatch.observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ["type"],
    attributeOldValue: true,
  });
  return () => typeWatch.disconnect();
}

function labelsOf(element: Element): string[] {
  const labels = isField(element) ? Array.from(element.labels ?? [], (label) => label.textContent ?? "") : [];
  const root = element.getRootNode() as Document | ShadowRoot;
  const ids = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
  return [...labels, ...ids.map((id) => root.getElementById?.(id)?.textContent ?? "")];
}

export function isSecretField(element: Element): boolean {
  if (!isValueField(element)) return false;
  if (element.matches("input[type=password]")) onceSecret.add(element);
  if (onceSecret.has(element)) return true;
  if (AUTOCOMPLETE.test(element.getAttribute("autocomplete") ?? "")) return true;
  const hints = HINTS.map((name) => element.getAttribute(name) ?? "");
  return [...hints, ...labelsOf(element)].some((text) =>
    saysSecret(text.replace(/([a-z])([A-Z])/g, "$1 $2")),
  );
}

let mayRead = false;

/** Off unless the person switched it on for this site. */
export function allowValues(isAllowed: boolean): void {
  mayRead = isAllowed;
}

function filledWith(element: Element): string {
  if (element instanceof HTMLSelectElement) return element.selectedOptions[0]?.text ?? "";
  return isField(element) ? element.value : (element.textContent ?? "");
}

/** What a field says about itself: that it is filled, and with what only where that is allowed. */
export function fillOf(element: Element): string {
  if (isSecretField(element)) return "secret field, not read";
  const value = filledWith(element);
  if (!value.trim()) return "empty";
  return mayRead ? `value ${safeText(value, 120)}` : "filled, value not read";
}
