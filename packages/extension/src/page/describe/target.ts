/** Turns an element into the protocol's `Target`: enough to find it, name it and tell it from its twins. */
import type { Target } from "@exploroo/protocol";
import { boxOf, contains, middleOf, rounded } from "../dom/boxes.js";
import { childrenOf, hasOwnText, INTERACTIVE, isRendered } from "../dom/tree.js";
import { bareAddress, safeText, scrub } from "../redact/scrub.js";
import { aroundOf } from "./around.js";
import { nameOf } from "./name.js";
import { LANDMARKS, roleOf } from "./role.js";
import { alikeOf, selectorOf, TEST_IDS } from "./selector.js";
import { stateOf } from "./state.js";
import { visibleText } from "./text.js";

const PICTURE = "canvas,img,svg,video";
const PLAIN_ROLES = new Set(["generic", "paragraph"]);

/** What a person would call it: its role, or simply "text". */
function kindWord(element: Element, role: string): string {
  if (!PLAIN_ROLES.has(role)) return role;
  return hasOwnText(element) ? "text" : "area";
}

const HEADINGS = "h1,h2,h3,h4,h5,h6,[role=heading]";
const WIDE = new Set([...LANDMARKS, ..."feed grid group list rowgroup table".split(" ")]);

/** What a person would call an element without a name: its text, or for a large part of the page its heading. */
function visibleName(element: Element, role: string, most: number): string {
  if (!WIDE.has(role)) return visibleText(element, most);
  const heading = element.querySelector(HEADINGS);
  return heading ? visibleText(heading, most) : "";
}

/** The name on the outline, such as `button · Save order`. */
export function shortLabel(element: Element): string {
  const role = roleOf(element);
  const word = kindWord(element, role);
  const name = word === "area" ? "" : nameOf(element, role) || visibleName(element, role, 40);
  return name ? `${word} · ${name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name}` : word;
}

/** An icon button without a name still says something in its markup. It is a hint, not a name. */
function iconHint(element: Element): string {
  const icon = element.matches("svg,img,i") ? element : element.querySelector("svg,img,i");
  const source = icon?.getAttribute("src") ?? "";
  const file = source.startsWith("data:") ? "" : bareAddress(source).split("/").at(-1);
  const hint =
    icon?.querySelector("use")?.getAttribute("href") || (source && file) || icon?.getAttribute("class");
  return hint ? `icon ${scrub(hint).slice(0, 40)}` : "";
}

function hintsWithoutName(element: Element): string[] {
  const alike = alikeOf(element);
  const order = alike.length > 1 ? `${alike.indexOf(element) + 1} of ${alike.length} alike` : "";
  return ["no accessible name", iconHint(element), order];
}

function spotIn(element: Element, point: { x: number; y: number }): string {
  const box = boxOf(element);
  const across = Math.round((100 * (point.x - box.x)) / box.width);
  const down = Math.round((100 * (point.y - box.y)) / box.height);
  return `pointed at ${across}% across, ${down}% down`;
}

const known = <K extends string>(key: K, value: string | undefined) =>
  (value ? { [key]: value } : {}) as { [key in K]?: string };

/** @param point where the person pointed, for charts and pictures. */
export function describe(element: Element, point?: { x: number; y: number }): Target {
  const role = roleOf(element);
  const accessible = nameOf(element, role);
  const name = accessible || visibleName(element, role, 200);
  const state = stateOf(element);
  if (!name) state.push(...hintsWithoutName(element));
  if (point && element.matches(PICTURE)) state.push(spotIn(element, point));
  const testId = TEST_IDS.map((id) => element.getAttribute(id)).find(Boolean);
  return {
    kind: "element",
    role: kindWord(element, role),
    name,
    box: rounded(boxOf(element)),
    state: state.filter(Boolean).slice(0, 12),
    around: aroundOf(element),
    ...known("selector", selectorOf(element)),
    ...known("testId", testId ? safeText(testId, 300) : ""),
  };
}

const isLeaf = (element: Element) => element.matches(`${INTERACTIVE},${PICTURE}`) || hasOwnText(element);

/** Controls and texts whose middle lies in the box, in reading order. */
function* leavesIn(node: Node, box: Target["box"]): Generator<Element> {
  for (const child of childrenOf(node)) {
    if (!(child instanceof Element) || !isRendered(child)) continue;
    const { x, y } = middleOf(boxOf(child));
    if (isLeaf(child) && contains(box, x, y)) yield child;
    else yield* leavesIn(child, box);
  }
}

function namesInside(anchor: Element, box: Target["box"], most = 8): string[] {
  const names: string[] = [];
  for (const leaf of leavesIn(anchor, box)) {
    names.push(shortLabel(leaf));
    if (names.length === most) break;
  }
  return names;
}

/** A drawn region is named by what lies in it, and tied to the element that holds all of it. */
export function describeRegion(anchor: Element, box: Target["box"]): Target {
  const name = namesInside(anchor, box).join("; ").slice(0, 300);
  return { ...describe(anchor), kind: "region", role: "region", name, box: rounded(box), state: [] };
}
