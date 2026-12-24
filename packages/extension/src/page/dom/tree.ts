/** Walks the page across shadow borders, the way it is rendered. No page script can observe any of this. */

export const INTERACTIVE =
  'button,a[href],input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=switch],[role=radio],[role=menuitem],[role=option],[contenteditable=""],[contenteditable=true]';

/** Also opens the page's own closed roots. `chrome.dom` exists only for extensions. */
export function shadowOf(element: Element): ShadowRoot | null {
  if (!(element instanceof HTMLElement)) return null;
  return element.shadowRoot ?? chrome.dom.openOrClosedShadowRoot(element) ?? null;
}

export function parentOf(element: Element): Element | null {
  if (element.assignedSlot) return element.assignedSlot;
  const parent = element.parentNode;
  if (parent instanceof ShadowRoot) return parent.host;
  return parent instanceof Element ? parent : null;
}

export function* ancestorsOf(element: Element): Generator<Element> {
  for (let at = parentOf(element); at; at = parentOf(at)) yield at;
}

export function closest(element: Element, selector: string): Element | null {
  if (element.matches(selector)) return element;
  for (const above of ancestorsOf(element)) if (above.matches(selector)) return above;
  return null;
}

export function holds(outer: Element, inner: Element): boolean {
  if (outer === inner) return true;
  for (const above of ancestorsOf(inner)) if (above === outer) return true;
  return false;
}

/** Children as rendered: shadow content, slotted nodes, then light children. */
export function childrenOf(node: Node): Iterable<Node> {
  if (node instanceof HTMLSlotElement) {
    const assigned = node.assignedNodes({ flatten: true });
    if (assigned.length > 0) return assigned;
  }
  return (node instanceof Element && shadowOf(node)?.childNodes) || node.childNodes;
}

export function* elementsIn(root: Node): Generator<Element> {
  for (const child of childrenOf(root)) {
    if (!(child instanceof Element)) continue;
    yield child;
    yield* elementsIn(child);
  }
}

export const isRendered = (element: Element) =>
  element.checkVisibility({ visibilityProperty: true, opacityProperty: true });

export const isBoxless = (element: Element) => getComputedStyle(element).display === "contents";

export const hasOwnText = (element: Element) =>
  Array.from(element.childNodes).some((node) => node instanceof Text && node.data.trim() !== "");
