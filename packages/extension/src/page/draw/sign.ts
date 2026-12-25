/** The state of the session in the corner of the page, by shape and by word. */
import { DOTS, TALLY, TALLY_HEIGHT, tallyWidth } from "../../design/shapes.js";
import type { RunningState } from "../../wire/to-page.js";

const WORDS: Record<RunningState["sign"]["state"], string> = {
  on: "on",
  listening: "listening",
  thinking: "thinking",
  waiting: "waiting for you",
};
const LATE = "on. Reload this page to be sure nothing is missed";

const SVG = "http://www.w3.org/2000/svg";
function picture(className: string, width: number, height: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  for (const [name, value] of Object.entries({
    class: className,
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
  }))
    svg.setAttribute(name, String(value));
  return svg;
}

function dots(): SVGSVGElement {
  const svg = picture("dots", 22, 10);
  for (const shape of DOTS) {
    const dot = document.createElementNS(SVG, "circle");
    for (const [name, value] of Object.entries(shape)) dot.setAttribute(name, String(value));
    svg.append(dot);
  }
  return svg;
}

/** One group is enough here. The panel shows the whole tally. */
function tally(count: number): SVGSVGElement {
  const strokes = Math.max(1, Math.min(count, TALLY.length));
  const svg = picture("stroke", tallyWidth(strokes), TALLY_HEIGHT);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", TALLY.slice(0, strokes).join(""));
  path.setAttribute("stroke-width", "1.8");
  svg.append(path);
  return svg;
}

function shapeOf({ state, waiting }: RunningState["sign"]): Element {
  if (state === "thinking") return dots();
  if (state === "waiting") return tally(waiting);
  const dot = document.createElement("span");
  dot.className = `sign sign-${state}`;
  return dot;
}

export class Sign {
  readonly #corner = document.createElement("div");
  readonly #chip = document.createElement("div");
  readonly #isLate: boolean;
  #shown = "";

  constructor(stage: Element, isLate: boolean) {
    this.#isLate = isLate;
    this.#corner.id = "corner";
    this.#chip.className = "chip state";
    this.#corner.append(this.#chip);
    stage.append(this.#corner);
  }

  show(sign: RunningState["sign"]): void {
    const key = `${sign.state}${sign.waiting}`;
    if (key === this.#shown) return;
    this.#shown = key;
    const word = this.#isLate && sign.state === "on" ? LATE : WORDS[sign.state];
    this.#chip.replaceChildren(shapeOf(sign), word);
  }
}
