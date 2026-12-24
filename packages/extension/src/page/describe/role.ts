/** The role a screen reader would say, from the `role` attribute or the element itself. */
import { closest } from "../dom/tree.js";

const BY_TAG: Record<string, string> = {
  article: "article",
  aside: "complementary",
  button: "button",
  canvas: "canvas",
  datalist: "listbox",
  dd: "definition",
  details: "group",
  dialog: "dialog",
  dt: "term",
  fieldset: "group",
  figure: "figure",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  hr: "separator",
  iframe: "iframe",
  li: "listitem",
  main: "main",
  menu: "list",
  meter: "meter",
  nav: "navigation",
  ol: "list",
  option: "option",
  output: "status",
  p: "paragraph",
  progress: "progressbar",
  search: "search",
  summary: "button",
  svg: "img",
  table: "table",
  tbody: "rowgroup",
  td: "cell",
  textarea: "textbox",
  tfoot: "rowgroup",
  thead: "rowgroup",
  tr: "row",
  ul: "list",
  video: "video",
};

const BY_INPUT: Record<string, string> = {
  button: "button",
  checkbox: "checkbox",
  image: "button",
  number: "spinbutton",
  radio: "radio",
  range: "slider",
  reset: "button",
  search: "searchbox",
  submit: "button",
};

const ONLY_BY_ATTRIBUTE =
  "alert alertdialog application banner checkbox columnheader combobox contentinfo document feed form grid gridcell img link listbox log marquee menu menubar menuitem menuitemcheckbox menuitemradio none note presentation radio radiogroup region rowheader scrollbar searchbox slider spinbutton switch tab tablist tabpanel textbox timer toolbar tooltip tree treegrid treeitem";
const KNOWN = new Set([...Object.values(BY_TAG), ...ONLY_BY_ATTRIBUTE.split(" ")]);

export const LANDMARKS = new Set(
  "banner complementary contentinfo dialog form main navigation region search".split(" "),
);

const isNamed = (element: Element) => element.matches("[aria-label],[aria-labelledby],[title]");
const isOfPage = (element: Element) => !closest(element, "article,aside,main,nav,section");

function inputRole(input: HTMLInputElement): string {
  return input.list ? "combobox" : (BY_INPUT[input.type] ?? "textbox");
}

/** Elements whose role depends on more than their name. */
const BY_LOOKING: Record<string, (element: Element) => string> = {
  a: (link) => (link.hasAttribute("href") ? "link" : "generic"),
  area: (link) => (link.hasAttribute("href") ? "link" : "generic"),
  img: (image) => (image.getAttribute("alt") === "" && !isNamed(image) ? "none" : "img"),
  input: (input) => inputRole(input as HTMLInputElement),
  select: (select) => (select.matches("[multiple],[size]:not([size='1'])") ? "listbox" : "combobox"),
  th: (cell) =>
    cell.matches("[scope=row]") || (!cell.hasAttribute("scope") && cell.closest("tbody"))
      ? "rowheader"
      : "columnheader",
  header: (header) => (isOfPage(header) ? "banner" : "generic"),
  footer: (footer) => (isOfPage(footer) ? "contentinfo" : "generic"),
  section: (section) => (isNamed(section) ? "region" : "generic"),
  form: (form) => (isNamed(form) ? "form" : "generic"),
};

export function roleOf(element: Element): string {
  const said = (element.getAttribute("role") ?? "").toLowerCase().split(/\s+/);
  const explicit = said.find((role) => KNOWN.has(role));
  if (explicit) return explicit;
  const tag = element.localName;
  if (Object.hasOwn(BY_LOOKING, tag)) return BY_LOOKING[tag]?.(element) ?? "generic";
  if (element.hasAttribute("contenteditable") && element instanceof HTMLElement && element.isContentEditable)
    return "textbox";
  return Object.hasOwn(BY_TAG, tag) ? (BY_TAG[tag] ?? "generic") : "generic";
}
