/** The visible structure of the page as lines: landmarks, headings, controls and messages. */
import { childrenOf, INTERACTIVE, isBoxless, isRendered } from "../dom/tree.js";
import { nameOf } from "./name.js";
import { LANDMARKS, roleOf } from "./role.js";
import { stateOf } from "./state.js";

const MOST_LINES = 400;
const LONGEST = 300;
const WORTH_A_LINE = new Set("alert dialog heading iframe img list status table".split(" "));

function levelOf(element: Element): string {
  return element.getAttribute("aria-level") ?? /^h([1-6])$/.exec(element.localName)?.[1] ?? "";
}

function lineFor(element: Element, role: string): string {
  const level = role === "heading" ? ` ${levelOf(element).slice(0, 2)}` : "";
  const name = nameOf(element, role);
  const state = element.matches(INTERACTIVE) ? stateOf(element) : [];
  return `${role}${level}${name ? ` · ${name}` : ""}${state.length > 0 ? ` (${state.join(", ")})` : ""}`;
}

/** Hidden parts and the layer itself are not the page. */
const isPart = (node: Node, skip: Element): node is Element =>
  node instanceof Element && node !== skip && (isRendered(node) || isBoxless(node));

function* linesOf(node: Node, depth: number, skip: Element): Generator<string> {
  for (const child of childrenOf(node)) {
    if (!isPart(child, skip)) continue;
    const role = roleOf(child);
    const isLandmark = LANDMARKS.has(role);
    const isControl = child.matches(INTERACTIVE);
    if (isLandmark || isControl || WORTH_A_LINE.has(role))
      yield `${"  ".repeat(Math.min(depth, 10))}${lineFor(child, role)}`.slice(0, LONGEST);
    if (!isControl) yield* linesOf(child, isLandmark ? depth + 1 : depth, skip);
  }
}

export function outlineOf(root: Element, skip: Element): string[] {
  const lines: string[] = [];
  for (const line of linesOf(root, 0, skip)) {
    lines.push(line);
    if (lines.length === MOST_LINES) break;
  }
  return lines;
}
