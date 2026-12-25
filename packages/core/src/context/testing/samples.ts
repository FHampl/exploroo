/** Small, valid pieces of a session for the tests in this folder. */
import type { Abilities, Mark, Step, Target, Trouble } from "@exploroo/protocol";
import type { Remark } from "../remark-recorder.js";

export const place = {
  origin: "https://shop.test",
  address: "https://shop.test/orders/new",
  title: "New order",
};
export const view = { width: 1440, height: 900, scale: 2 };
export const abilities: Abilities = {
  console: true,
  network: true,
  picture: true,
  outline: true,
  microphone: true,
};

export function target(name: string, more: Partial<Target> = {}): Target {
  const box = { x: 640, y: 380, width: 120, height: 24 };
  return { kind: "element", role: "cell", name, box, selector: `#${name}`, state: [], ...more };
}

export function mark(number: number, at: number, more: Partial<Mark> = {}): Mark {
  return { number, at, how: "picked", target: target(`m${number}`), ...more };
}

export function step(at: number, kind: Step["kind"], name?: string): Step {
  return { at, kind, place, ...(name === undefined ? {} : { target: { role: "button", name } }) };
}

export function trouble(at: number, message: string, more: Partial<Trouble> = {}): Trouble {
  return { at, kind: "console", message, ...more };
}

export function remark(text: string, marks: Mark[] = []): Remark {
  return { id: "r1", mode: "voice", place, view, startedAt: 100_000, words: { text, spoken: true, marks } };
}

/** The same numbers on every run, so a failure can be repeated. */
export function seeded(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * below);
  };
}
