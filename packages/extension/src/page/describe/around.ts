/** What stands around an element, so that one "total" can be told from another. */
import type { Target } from "@exploroo/protocol";
import { ancestorsOf, closest } from "../dom/tree.js";
import { clean, safeText } from "../redact/scrub.js";
import { nameOf } from "./name.js";
import { LANDMARKS, roleOf } from "./role.js";
import { TEST_IDS } from "./selector.js";
import { piecesOf, visibleText } from "./text.js";

const HEADINGS = "h1,h2,h3,h4,h5,h6,[role=heading]";

/** The heading a reader would say this sits under: the last one before it, going outwards. */
function headingOf(element: Element): string {
  for (const at of [element, ...ancestorsOf(element)]) {
    if (at !== element && at.matches(HEADINGS)) return visibleText(at, 80);
    for (let beside = at.previousElementSibling; beside; beside = beside.previousElementSibling) {
      const last = beside.matches(HEADINGS) ? beside : Array.from(beside.querySelectorAll(HEADINGS)).at(-1);
      if (last) return visibleText(last, 80);
    }
  }
  return "";
}

function landmarkOf(element: Element): string {
  for (const at of ancestorsOf(element)) {
    const role = roleOf(at);
    if (LANDMARKS.has(role)) return clean(`${role} ${nameOf(at, role)}`).slice(0, 120);
  }
  return "";
}

/** The part of the app it belongs to, as its makers call it. */
function componentOf(element: Element): string {
  for (const at of ancestorsOf(element)) {
    const id = TEST_IDS.map((name) => at.getAttribute(name)).find(Boolean);
    if (id) return `part ${safeText(id, 60)}`;
    if (at.localName.includes("-")) return `part ${at.localName.slice(0, 60)}`;
  }
  return "";
}

function columnOf(row: Element, cell: Element): string {
  const cells = Array.from(row.children) as Partial<HTMLTableCellElement>[];
  const before = cells
    .slice(0, cells.indexOf(cell as HTMLTableCellElement))
    .reduce((sum, one) => sum + (one.colSpan ?? 1), 0);
  const table = closest(row, "table") as HTMLTableElement | null;
  let reached = 0;
  for (const header of Array.from(table?.tHead?.rows ?? []).at(-1)?.cells ?? []) {
    reached += header.colSpan;
    if (reached > before) return header === cell ? "" : visibleText(header, 60);
  }
  return "";
}

/** In a table the row and the column say more than the text next to it. */
function cellWords(element: Element): string[] {
  const cell = closest(element, "td,th,[role=cell],[role=gridcell]");
  const row = cell && closest(cell, "tr,[role=row]");
  if (!cell || !row) return [];
  const first = Array.from(row.children).find((one) => one !== cell && visibleText(one, 60));
  const column = columnOf(row, cell);
  return [first ? `row ${visibleText(first, 60)}` : "", column ? `column ${column}` : ""];
}

/** The texts just before and after, from the smallest ancestor that says more than the element does. */
function textsBeside(element: Element): { before: string[]; after: string[] } {
  const own = new Set(Array.from(piecesOf(element), (piece) => piece.node));
  let up = 0;
  for (const at of ancestorsOf(element)) {
    up += 1;
    if (up > 6) break;
    const others = Array.from(piecesOf(at, 60)).filter((piece) => !own.has(piece.node));
    if (others.length === 0) continue;
    const isBefore = (node: Node) =>
      (element.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
    const texts = (wanted: boolean) =>
      others.filter(({ node }) => isBefore(node) === wanted).map(({ text }) => text.slice(0, 80));
    return { before: texts(true).slice(-2), after: texts(false).slice(0, 2) };
  }
  return { before: [], after: [] };
}

export function aroundOf(element: Element): NonNullable<Target["around"]> {
  const { before, after } = textsBeside(element);
  const [label = "", ...others] = before.toReversed();
  const neighbours = [...cellWords(element), ...others, ...after, componentOf(element)].filter(Boolean);
  const around = { heading: headingOf(element), landmark: landmarkOf(element), label };
  const said = Object.fromEntries(Object.entries(around).filter(([, text]) => text));
  return neighbours.length > 0 ? { ...said, neighbours: neighbours.slice(0, 6) } : said;
}
