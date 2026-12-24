/** Pointing by keyboard: from the element pointed at to the next control, its parent, its first child or its sibling. */
import { childrenOf, elementsIn, INTERACTIVE, isRendered, parentOf } from "../dom/tree.js";

export type Way = "next" | "previous" | "out" | "in" | "after" | "before";

const WAYS: Record<string, Way> = {
  Tab: "next",
  ArrowUp: "out",
  ArrowDown: "in",
  ArrowRight: "after",
  ArrowLeft: "before",
};

export function wayOf({ key, shiftKey, ctrlKey, altKey, metaKey }: KeyboardEvent): Way | undefined {
  if (ctrlKey || altKey || metaKey || !Object.hasOwn(WAYS, key)) return undefined;
  if (key === "Tab") return shiftKey ? "previous" : "next";
  return shiftKey ? undefined : WAYS[key];
}

const isStop = (element: Element) => element.matches(`${INTERACTIVE},iframe`) && isRendered(element);

function control(from: Element | null, step: 1 | -1, skip: Element): Element | null {
  const all = Array.from(elementsIn(document)).filter((element) => element !== skip);
  const start = from ? all.indexOf(from) : -1;
  const ahead = step === 1 ? all.slice(start + 1) : all.slice(0, Math.max(0, start)).reverse();
  return ahead.find(isStop) ?? null;
}

const visibleChildren = (element: Element) =>
  Array.from(childrenOf(element)).filter(
    (child): child is Element => child instanceof Element && isRendered(child),
  );

function sibling(from: Element, step: 1 | -1): Element | null {
  const parent = parentOf(from);
  const all = parent ? visibleChildren(parent) : [];
  return all[all.indexOf(from) + step] ?? null;
}

function outOf(from: Element): Element | null {
  const parent = parentOf(from);
  return parent === document.body || parent === document.documentElement ? null : parent;
}

/** Nothing when there is no way to go. The outline then stays where it is. */
export function walk(from: Element | null, way: Way, skip: Element): Element | null {
  if (way === "next") return control(from, 1, skip);
  if (way === "previous") return control(from, -1, skip);
  if (!from) return control(null, 1, skip);
  if (way === "out") return outOf(from);
  if (way === "in") return visibleChildren(from)[0] ?? null;
  return sibling(from, way === "after" ? 1 : -1);
}
