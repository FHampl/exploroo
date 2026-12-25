/** The blue outline around what is pointed at, with its name on a label. */

import type { Box } from "@exploroo/protocol";
import { shortLabel } from "../describe/target.js";
import { boxOf } from "../dom/boxes.js";
import { coverer } from "./cover.js";
import { isInside, nameSpot } from "./place.js";

const GAP = 5;

function part(className: string): HTMLDivElement {
  const element = document.createElement("div");
  element.className = className;
  element.hidden = true;
  return element;
}

/** On whole device pixels, or the thin line blurs. */
const snap = (value: number) => Math.round(value * devicePixelRatio) / devicePixelRatio;

export class Outline {
  element: Element | null = null;
  readonly #box = part("outline");
  readonly #name = part("name");
  #size = { width: 0, height: 0 };
  /** Where the name stands from the outline's corner, for as long as the outline keeps its size. */
  #side: { x: number; y: number; key: string } | undefined;

  constructor(stage: Element) {
    stage.append(this.#box, this.#name);
  }

  show(element: Element | null): void {
    if (element === this.element) return;
    this.element = element;
    this.#box.hidden = !element;
    this.#name.hidden = !element;
    if (!element) return;
    this.#name.textContent = shortLabel(element);
    this.#size = { width: this.#name.offsetWidth, height: this.#name.offsetHeight };
    this.#side = undefined;
    this.#place(element);
  }

  refresh(): void {
    if (this.element?.isConnected) this.#place(this.element);
    else this.show(null);
  }

  #place(element: Element): void {
    const box = boxOf(element);
    const left = Math.max(1, snap(box.x - GAP));
    const top = Math.max(1, snap(box.y - GAP));
    const right = Math.min(innerWidth - 1, snap(box.x + box.width + GAP));
    const bottom = Math.min(innerHeight - 1, snap(box.y + box.height + GAP));
    this.#box.style.transform = `translate(${left}px,${top}px)`;
    this.#box.style.width = `${Math.max(0, right - left)}px`;
    this.#box.style.height = `${Math.max(0, bottom - top)}px`;
    const { x, y } = this.#nameAt({ x: left, y: top, width: right - left, height: bottom - top });
    this.#name.style.transform = `translate(${x}px,${y}px)`;
  }

  /** Looks for free room once. While the page scrolls, the name keeps its side as long as it stays in the window. */
  #nameAt(outline: Box): { x: number; y: number } {
    const view = { width: innerWidth, height: innerHeight };
    const key = [outline.width, outline.height, view.width, view.height].map(Math.round).join();
    const side = this.#side;
    const kept = side && { x: outline.x + side.x, y: outline.y + side.y };
    if (kept && side.key === key && isInside({ ...kept, ...this.#size }, view)) return kept;
    const { x, y } = nameSpot(outline, this.#size, view, coverer());
    this.#side = { x: x - outline.x, y: y - outline.y, key };
    return { x: snap(x), y: snap(y) };
  }
}
