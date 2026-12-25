/** The pointing samples: short remarks that mean nothing without the mark, on pages full of look-alikes. */
import { readFileSync } from "node:fs";
import type { Kind } from "@exploroo/protocol";

const FOLDER = new URL("../../fixtures/pointing/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, FOLDER), "utf8");

export interface PointAt {
  /** The `data-t` of the element that is meant. */
  target: string;
  /** The element to click, when the target is only a part of it, and where in it, from 0 to 1. */
  element?: string;
  point?: [number, number];
  /** Drawn around everything between these two. */
  region?: [string, string];
}

export interface Sample {
  id: string;
  app: string;
  /** `[1]` stands where the first mark belongs. */
  words: string;
  marks: PointAt[];
  type: Kind;
  /** For each mark, patterns that a good name of it contains. */
  say: string[][];
  hostile?: boolean;
}

export const readSamples = (): Sample[] => JSON.parse(read("samples.json")).samples;

/** The pages of the samples by file name, for `startDemoApp({ pages })`. */
export const pointingPages = (): Record<string, string> =>
  Object.fromEntries(
    ["orders", "dashboard", "components", "frame", "pay"].map((name) => [
      `${name}.html`,
      read(`${name}.html`),
    ]),
  );
