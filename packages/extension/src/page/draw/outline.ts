/** The blue outline around what is pointed at, with its name on a label. */

import { shortLabel } from "../describe/target.js";
import { boxOf } from "../dom/boxes.js";

const GAP = 5;
const EDGE = 2;

function part(className: string): HTMLDivElement {
  const element = document.createElement("div");
  element.className = className;
  element.hidden = true;
  return element;
}

/** On whole device pixels, or the thin line blurs. */
const snap = (value: number) => Math.round(value * devicePixelRatio) / devicePixelRatio;
const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(value, most));

export class Outline {
  element: Element | null = null;
  readonly #box = part("outline");
  readonly #name = part("name");
  #size = { width: 0, height: 0 };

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
    const x = clamp(left, EDGE, Math.max(EDGE, innerWidth - this.#size.width - EDGE));
    this.#name.style.transform = `translate(${x}px,${this.#nameTop(top, bottom)}px)`;
  }

  /** Below the element, else above it, else inside. */
  #nameTop(top: number, bottom: number): number {
    const { height } = this.#size;
    if (bottom + 3 + height < innerHeight) return bottom + 3;
    return top - 3 - height > 0 ? top - 3 - height : bottom - height - 3;
  }
}
