/** Keeps one closed shadow root on top of the page, whatever the page does to it. */
import { shadowOf } from "../dom/tree.js";
import { layerSheet } from "./styles.js";

const LOOKS_PER_PROBE = 4;
const FIGHT = { removals: 5, within: 2000 };

function make(id: string): HTMLDivElement {
  const element = document.createElement("div");
  element.id = id;
  return element;
}

/** A place in a closed root on `<body>`, where the page's observers and listeners cannot see the host. */
function harbourInBody(known: WeakMap<Element, ShadowRoot>): ShadowRoot | undefined {
  const { body } = document;
  if (!body) return undefined;
  const found = known.get(body);
  if (found || shadowOf(body)) return found;
  const closed = body.attachShadow({ mode: "closed" });
  closed.append(document.createElement("slot"));
  known.set(body, closed);
  return closed;
}

/** The host is a popover on `<html>`: the top layer lies above any z-index. */
export class Host {
  readonly element = document.createElement("div");
  readonly stage = make("stage");
  readonly #ruler = make("ruler");
  readonly #harbours = new WeakMap<Element, ShadowRoot>();
  readonly #observer = new MutationObserver(() => this.keep());
  #removals: number[] = [];
  #isHiding = false;
  #isRunning = false;
  #isRaising = false;
  #under: Element | null = null;
  #looks = 0;

  constructor() {
    const root = this.element.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [layerSheet()];
    // Without this, `window.find()` and a selection read the text of a closed root.
    this.stage.inert = true;
    root.append(this.#ruler, this.stage);
  }

  start(): void {
    this.#isRunning = true;
    this.#attach();
    this.#observer.observe(document, { childList: true });
    this.#observer.observe(document.documentElement, { childList: true });
    this.#observer.observe(this.element, { attributes: true });
  }

  stop(): void {
    this.#isRunning = false;
    this.#observer.disconnect();
    this.element.remove();
    this.stage.replaceChildren();
  }

  get #isUp(): boolean {
    const { element } = this;
    return (
      element.isConnected && element.getAttribute("popover") === "manual" && element.matches(":popover-open")
    );
  }

  /** Comes back when the page takes the host away. A page that insists wins a round, never the main thread. */
  keep(): void {
    if (!this.#isRunning || this.#isUp) return;
    const now = performance.now();
    this.#removals = [...this.#removals, now].filter((at) => now - at < FIGHT.within);
    if (this.#removals.length > FIGHT.removals) this.#isHiding = true;
    if (this.#removals.length <= FIGHT.removals * 2) this.#attach();
  }

  #attach(): void {
    const { element } = this;
    const home = (this.#isHiding && harbourInBody(this.#harbours)) || document.documentElement;
    if (!home) return;
    if (element.parentNode !== home) home.append(element);
    if (element.getAttribute("popover") !== "manual") element.setAttribute("popover", "manual");
    if (!element.matches(":popover-open")) element.showPopover();
    this.calibrate();
  }

  /** Undoes zoom and anything else that would make our pixels differ from the page's client rects. */
  calibrate(): void {
    const { x, y, width } = this.#ruler.getBoundingClientRect();
    const factor = width > 0 ? 100 / width : 1;
    // `zoom` and not a scale: a scaled stroke is resampled and turns pale.
    const zoom = Math.abs(factor - 1) < 0.001 ? "" : String(factor);
    const transform = x || y ? `translate(${-x}px,${-y}px)` : "";
    const { style } = this.stage;
    if (style.zoom !== zoom) style.zoom = zoom;
    if (style.transform !== transform) style.transform = transform;
  }

  /** The top layer is ordered by opening time, so opening again means going on top. */
  raise(): void {
    if (this.#isRaising || !this.#isRunning) return;
    this.#isRaising = true;
    requestAnimationFrame(() => {
      this.#isRaising = false;
      if (!this.#isRunning || !this.element.isConnected) return;
      if (this.element.matches(":popover-open")) this.element.hidePopover();
      this.element.showPopover();
      this.calibrate();
    });
  }

  /**
   * Whether something is drawn above us here. The ruler becomes hittable for one synchronous question, and that makes
   * the browser draw a frame. So while the same thing of the page lies here, it asks only every few looks.
   */
  isCovered(x: number, y: number): boolean {
    const under = document.elementFromPoint(x, y);
    this.#looks += 1;
    if (under === this.#under && this.#looks < LOOKS_PER_PROBE) return false;
    this.#under = under;
    this.#looks = 0;
    this.#ruler.className = "probe";
    const top = document.elementFromPoint(x, y);
    this.#ruler.className = "";
    const own = this.element.parentNode instanceof ShadowRoot ? document.body : this.element;
    return top !== null && top !== own;
  }
}
