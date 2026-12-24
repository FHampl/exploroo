/** Finds the element a person means at a point, also when the page hides it from the usual question. */
import { boxOf, contains } from "../dom/boxes.js";
import { closest, INTERACTIVE, isRendered, shadowOf } from "../dom/tree.js";

const PAINTS = "canvas,img,video,iframe,svg,object,embed";
const TALLEST_CONTROL = 96;
const LARGEST_ICON = 48;

/** An empty, unpainted sheet over most of the window. Nobody can see it, so nobody means it. */
function isVeil(element: Element): boolean {
  if (element.childElementCount > 0 || element.matches(PAINTS) || element.textContent?.trim()) return false;
  const box = boxOf(element);
  if (box.width < innerWidth * 0.8 || box.height < innerHeight * 0.8) return false;
  const style = getComputedStyle(element);
  const isClear = style.backgroundColor === "transparent" || /, 0\)$/.test(style.backgroundColor);
  return Number(style.opacity) < 0.05 || (isClear && style.backgroundImage === "none");
}

/** For pages that switch pointer events off: the smallest rendered box at the point, the last one on a tie. */
function byGeometry(root: ParentNode, x: number, y: number): Element | null {
  let best: Element | null = null;
  let smallest = Number.POSITIVE_INFINITY;
  const visit = (node: ParentNode) => {
    for (const element of node.children) {
      const box = boxOf(element);
      const area = box.width * box.height;
      if (area > 0 && area <= smallest && contains(box, x, y) && isRendered(element)) {
        best = element;
        smallest = area;
      }
      const inner = shadowOf(element);
      if (inner) visit(inner);
      visit(element);
    }
  };
  visit(root);
  return best;
}

function topmost(root: Document | ShadowRoot, x: number, y: number, skip: Element): Element | null {
  const first = root.elementFromPoint(x, y);
  if (!first || (first !== skip && !isVeil(first))) return first;
  const isMeant = (one: Element) => one !== skip && one.getRootNode() === root && !isVeil(one);
  return root.elementsFromPoint(x, y).find(isMeant) ?? null;
}

/** From the document down through every shadow root under the point. */
function deepest(x: number, y: number, skip: Element): Element | null {
  let found: Element | null = null;
  let root: Document | ShadowRoot | null = document;
  while (root) {
    const hit: Element | null = topmost(root, x, y, skip);
    if (!hit || hit === found || (root !== document && hit.getRootNode() !== root)) break;
    found = hit;
    root = shadowOf(hit);
  }
  return found;
}

/** Disabled buttons often let the pointer through and would be reported as what lies behind them. */
function disabledChild(element: Element, x: number, y: number): Element | undefined {
  if (element.childElementCount > 60) return undefined;
  return Array.from(element.children).find(
    (child) =>
      child.matches(INTERACTIVE) &&
      contains(boxOf(child), x, y) &&
      getComputedStyle(child).pointerEvents === "none",
  );
}

/** People point at a button, not at the drawing inside it. */
export function meantBy(element: Element): Element {
  const control = closest(element, INTERACTIVE);
  if (control && boxOf(control).height <= TALLEST_CONTROL) return control;
  const svg = element instanceof SVGElement ? (element.ownerSVGElement ?? element) : null;
  return svg && boxOf(svg).width <= LARGEST_ICON ? svg : element;
}

const isPage = (element: Element | null) =>
  !element || element === document.documentElement || element === document.body;

function needsGeometry(modal: Element | null): boolean {
  const { documentElement, body } = document;
  return (
    modal !== null || [documentElement, body].some((one) => getComputedStyle(one).pointerEvents === "none")
  );
}

export function elementAt(x: number, y: number, skip: Element): Element | null {
  let found = deepest(x, y, skip);
  const modal = document.querySelector("dialog:modal");
  const isBackdrop = found !== null && found === modal && !contains(boxOf(modal), x, y);
  if (isPage(found) || isBackdrop)
    found = document.body && needsGeometry(modal) ? byGeometry(document.body, x, y) : null;
  return found && meantBy(disabledChild(found, x, y) ?? found);
}
