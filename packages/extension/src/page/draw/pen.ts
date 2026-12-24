/** Pen strokes as SVG paths: a circle for a bug, two strokes for an improvement, a wave for a question. */
import type { Box, Kind } from "@exploroo/protocol";

export type Point = [x: number, y: number];

const short = (value: number) => value.toFixed(1);
const at = ([x, y]: Point) => `${short(x)} ${short(y)}`;
const between = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** A curve through the middles of the points, as a hand would smooth them. */
export function smooth(points: Point[]): string {
  const [first, ...rest] = points;
  const last = rest.at(-1);
  if (!first || !last) return "";
  const curves = rest
    .slice(0, -1)
    .map((point, index) => `Q${at(point)} ${at(between(point, rest[index + 1] ?? last))}`);
  return `M${at(first)}${curves.join("")}L${at(last)}`;
}

const STEPS = 18;

/** One stroke that starts at the upper right, leans a little, wobbles a little and runs past its start. */
function circle(width: number, height: number, seed: number): string {
  const lean = seed % 2 === 1 ? -0.07 : 0.05;
  const points = Array.from({ length: STEPS + 2 }, (_, step): Point => {
    const angle = -0.9 + (step / STEPS) * Math.PI * 2;
    const reach = 1 + 0.025 * Math.sin(step * 1.3 + seed * 1.7) + (step >= STEPS ? 0.05 : 0);
    const x = (width / 2) * reach * Math.cos(angle);
    const y = (height / 2) * reach * Math.sin(angle);
    return [width / 2 + x - y * lean, height / 2 + y + x * lean * (height / width)];
  });
  return smooth(points);
}

/** The two strokes of the drawing, stretched to the width. */
function underline(width: number, height: number): string {
  const x = (part: number) => short((part / 300) * width);
  const y = (part: number) => short(height - 9 + part * 0.45);
  const long = `M${x(3)} ${y(13)}C${x(60)} ${y(7)} ${x(140)} ${y(5)} ${x(297)} ${y(8)}`;
  return `${long}M${x(40)} ${y(18)}C${x(110)} ${y(13)} ${x(180)} ${y(12)} ${x(255)} ${y(14)}`;
}

function wave(width: number, height: number): string {
  const waves = Math.max(3, Math.round(width / 9));
  const points = Array.from({ length: waves + 1 }, (_, index): Point => {
    const side = index % 2 === 0 ? 1.8 : -1.8;
    return [(index / waves) * width, height - 4 + side];
  });
  return smooth(points);
}

export function strokeFor(kind: Kind, size: Pick<Box, "width" | "height">, seed: number): string {
  if (kind === "improvement") return underline(size.width, size.height);
  return kind === "question" ? wave(size.width, size.height) : circle(size.width, size.height, seed);
}

/** Up to this width a thing is small, such as an icon button with others right beside it. */
const SMALL = 40;

/** How far a mark reaches beyond what it marks. A circle leaves words more room than it leaves an icon. */
export function reachOf(kind: Kind, width: number): { x: number; y: number } {
  if (kind !== "bug") return { x: 4, y: 8 };
  const room = Math.max(0, width - SMALL);
  return { x: Math.min(16, 6 + room / 2), y: Math.min(8, 6 + room / 10) };
}

const SVG = "http://www.w3.org/2000/svg";

/** Every stroke lies on a paper halo, so it reads on a light, a dark and a busy page. */
export function createPen(): { svg: SVGSVGElement; draw(path: string): void } {
  const svg = document.createElementNS(SVG, "svg");
  const paths = ["halo", "pen"].map((name) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("class", name);
    path.setAttribute("pathLength", "1");
    return path;
  });
  svg.append(...paths);
  const draw = (stroke: string) => {
    for (const path of paths) path.setAttribute("d", stroke);
  };
  return { svg, draw };
}
