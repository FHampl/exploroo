/** The shortest selector that finds one element, made of what survives a rebuild of the page. */
import { scrub } from "../redact/scrub.js";

export const TEST_IDS = ["data-testid", "data-test-id", "data-test", "data-cy", "data-qa"];
const ATTRIBUTES = [...TEST_IDS, "id", "name", "aria-label", "href", "title", "alt", "role", "type"];
const LONGEST = 300;

/** A path that starts at one of these survives a change elsewhere on the page. */
const STEADY = new Set(["main", "nav", "aside", "form", "table", "dialog", "body"]);

/** Made-up ids change on every build or render, so they are worse than none. */
const MADE_UP = /\d{4,}|[:«»]|^(?:ember|react|radix|headlessui|mui)|(?=.*\d)(?=.*[a-z])[a-z0-9]{8,}$/i;

function isUsable(name: string, value: string | null): value is string {
  if (!value || value.length > 40 || scrub(value) !== value) return false;
  if (name === "id") return !MADE_UP.test(value);
  return name !== "href" || !/[?#]./.test(value);
}

function selectorsFor(element: Element): string[] {
  const tag = CSS.escape(element.localName);
  return ATTRIBUTES.flatMap((name) => {
    const value = element.getAttribute(name);
    if (!isUsable(name, value)) return [];
    if (name === "id") return [`#${CSS.escape(value)}`];
    return [`${TEST_IDS.includes(name) ? "" : tag}[${name}="${CSS.escape(value)}"]`];
  });
}

export function alikeOf(element: Element): Element[] {
  return Array.from(element.parentNode?.children ?? []).filter((one) => one.localName === element.localName);
}

function byPlace(element: Element): string {
  const alike = alikeOf(element);
  const tag = CSS.escape(element.localName);
  return alike.length > 1 ? `${tag}:nth-of-type(${alike.indexOf(element) + 1})` : tag;
}

function within(root: ParentNode, element: Element): string {
  const isUnique = (selector: string) => root.querySelectorAll(selector).length === 1;
  const direct = selectorsFor(element).find(isUnique);
  if (direct) return direct;
  let path = byPlace(element);
  for (let above = element.parentElement; above; above = above.parentElement) {
    const steady = STEADY.has(above.localName) ? [above.localName] : [];
    const anchor = [...selectorsFor(above), ...steady].find(isUnique);
    if (anchor && isUnique(`${anchor} ${path}`)) return `${anchor} ${path}`;
    path = `${byPlace(above)} > ${path}`;
  }
  return path;
}

/** `>>>` marks a step into a shadow root. Too long to be whole means none: half a selector finds the wrong thing. */
export function selectorOf(element: Element): string {
  const parts: string[] = [];
  let at = element;
  for (;;) {
    const root = at.getRootNode();
    if (!(root instanceof Document || root instanceof ShadowRoot)) break;
    parts.unshift(within(root, at));
    if (root instanceof Document) break;
    at = root.host;
  }
  const selector = parts.join(" >>> ");
  return selector.length <= LONGEST ? selector : "";
}

/** Finds an element again after the page has drawn itself anew. */
export function findAgain(selector: string): Element | null {
  if (!selector || selector.includes(">>>")) return null;
  const found = document.querySelectorAll(selector);
  return found.length === 1 ? (found[0] ?? null) : null;
}
