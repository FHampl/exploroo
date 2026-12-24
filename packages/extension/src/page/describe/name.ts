/** The accessible name, in the order of the W3C steps, with one difference: the value of a field is never a name. */
import { isButtonInput, isControl } from "../redact/fields.js";
import { safeText } from "../redact/scrub.js";
import { roleOf } from "./role.js";
import { visibleText } from "./text.js";

const LONGEST = 200;

const NAMED_BY_CONTENT = new Set(
  "button cell checkbox columnheader gridcell heading link menuitem menuitemcheckbox menuitemradio option radio rowheader switch tab tooltip treeitem".split(
    " ",
  ),
);
const CAPTION: Record<string, string> = {
  fieldset: "legend",
  figure: "figcaption",
  table: "caption",
  svg: "title",
};
const DEFAULT_BUTTON: Record<string, string> = { submit: "Submit", reset: "Reset" };

/** The visible text, then the names of pictures and of children with a label of their own. */
function contentName(element: Element): string {
  const parts = [visibleText(element, LONGEST)];
  for (const child of element.querySelectorAll("img[alt],svg,[aria-label]")) {
    if (isControl(child) || child.closest("[aria-hidden=true]")) continue;
    parts.push(
      child.getAttribute("aria-label") ??
        child.getAttribute("alt") ??
        child.querySelector("title")?.textContent ??
        "",
    );
  }
  return parts.join(" ");
}

function byIds(element: Element): string {
  const root = element.getRootNode();
  if (!(root instanceof Document || root instanceof ShadowRoot)) return "";
  return (element.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .map((id) => id && root.getElementById(id))
    .map((label) => (label ? (label.getAttribute("aria-label") ?? contentName(label)) : ""))
    .join(" ");
}

function byNature(element: Element): string {
  const labels = (element as Partial<HTMLInputElement>).labels;
  if (labels?.length) return Array.from(labels, contentName).join(" ");
  if (isButtonInput(element)) return element.value || (DEFAULT_BUTTON[element.type] ?? "");
  if (element.matches("img,area,input[type=image]")) return element.getAttribute("alt") ?? "";
  const caption = Object.hasOwn(CAPTION, element.localName) && CAPTION[element.localName];
  return caption ? (element.querySelector(`:scope > ${caption}`)?.textContent ?? "") : "";
}

export function nameOf(element: Element, role = roleOf(element)): string {
  const isNamedByContent = NAMED_BY_CONTENT.has(role) && !isControl(element);
  const steps = [
    () => byIds(element),
    () => element.getAttribute("aria-label"),
    () => byNature(element),
    () => (isNamedByContent ? contentName(element) : ""),
    () => element.getAttribute("title"),
    () => element.getAttribute("placeholder"),
  ];
  for (const read of steps) {
    const name = safeText(read() ?? "", LONGEST);
    if (name) return name;
  }
  return "";
}
