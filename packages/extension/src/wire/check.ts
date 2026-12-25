/** The worker's check of everything a page sends or answers. Not for the page: the schemas would cost it its budget. */
import { Box, Place, Step, Target, Trouble, View } from "@exploroo/protocol";
import type { FromPage, Measurement, PageKey } from "./from-page.js";
import { MOST_MARKS } from "./rules.js";

type Loose = Record<string, unknown>;

/** Thrown and caught in this file only, so each reader below can stay one line per field. */
class Unexpected extends Error {}

function must<T>(isFine: boolean, value: T): T {
  if (!isFine) throw new Unexpected();
  return value;
}

const object = (value: unknown) => must(typeof value === "object" && value !== null, value) as Loose;
const flag = (value: unknown) => must(typeof value === "boolean", value) as boolean;
const time = (value: unknown) => must(Number.isFinite(value) && (value as number) >= 0, value) as number;
const finite = (value: unknown) => must(Number.isFinite(value), value) as number;
const text = (value: unknown, max = 300) =>
  must(typeof value === "string" && value.length > 0 && value.length <= max, value) as string;
const oneOf = <T extends string>(value: unknown, known: readonly T[]) =>
  must(known.includes(value as T), value) as T;

function list<T>(value: unknown, max: number, read: (one: unknown) => T): T[] {
  return (must(Array.isArray(value) && value.length <= max, value) as unknown[]).map(read);
}

const KEYS: readonly PageKey[] = ["talk-down", "talk-up", "escape"];

const READERS: { [T in FromPage["type"]]: (value: Loose) => Extract<FromPage, { type: T }> } = {
  here: ({ place, view, top, late }) => ({
    type: "here",
    place: Place.parse(place),
    view: View.parse(view),
    top: flag(top),
    late: flag(late),
  }),
  moved: ({ place, view }) => ({ type: "moved", place: Place.parse(place), view: View.parse(view) }),
  pointer: () => ({ type: "pointer" }),
  mark: ({ at, how, target }) => ({
    type: "mark",
    at: time(at),
    how: oneOf(how, ["picked", "drawn"]),
    target: Target.parse(target),
  }),
  rest: ({ at, target }) => ({ type: "rest", at: time(at), target: Target.parse(target) }),
  journey: ({ steps, trouble }) => ({
    type: "journey",
    steps: list(steps, 50, (step) => Step.parse(step)),
    trouble: list(trouble, 50, (one) => Trouble.parse(one)),
  }),
  key: ({ at, key }) => ({ type: "key", at: time(at), key: oneOf(key, KEYS) }),
  frame: ({ key, from }) => ({ type: "frame", key: text(key, 100), from: text(from) }),
};

/** `undefined` for anything a sound page layer would not have sent. */
function attempt<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

export function readFromPage(value: unknown): FromPage | undefined {
  return attempt(() => {
    const message = object(value);
    const type = text(message.type);
    must(Object.hasOwn(READERS, type), type);
    return READERS[type as FromPage["type"]](message);
  });
}

export function readMeasurement(value: unknown): Measurement | undefined {
  return attempt(() => {
    const { origin, view, secrets, marks, frames } = object(value);
    return {
      origin: text(origin),
      view: View.parse(view),
      secrets: list(secrets, 5000, (box) => Box.parse(box)),
      marks: list(marks, MOST_MARKS, (one) => {
        const { number, box, shown, drawn } = object(one);
        const isNumber = Number.isInteger(number) && time(number) >= 1 && time(number) <= MOST_MARKS;
        const mark = { number: must(isNumber, number) as number, box: Box.parse(box), shown: flag(shown) };
        if (drawn === undefined) return mark;
        const { stroke, tag } = object(drawn);
        return { ...mark, drawn: { stroke: Box.parse(stroke), tag: Box.parse(tag) } };
      }),
      frames: list(frames, 200, (one) => {
        const { key, box, inner } = object(one);
        const { x, y, scale } = object(inner);
        return {
          key: text(key, 100),
          box: Box.parse(box),
          inner: { x: finite(x), y: finite(y), scale: must(finite(scale) > 0, scale) as number },
        };
      }),
    };
  });
}

export function readOutline(value: unknown): string[] | undefined {
  return attempt(() => list(value, 400, (line) => text(line)));
}

export function readElement(value: unknown): Target | undefined {
  return attempt(() => Target.parse(value));
}
