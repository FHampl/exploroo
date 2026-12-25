/** What the in-page layer tells the worker. Every frame speaks for itself, and `sender` says which tab and frame it is. */
import type { Box, Mark, Place, Step, Target, Trouble, View } from "@exploroo/protocol";
import type { PageState } from "./to-page.js";

/**
 * All of it comes from inside a page that may be hostile. The worker checks each message with `check.ts`, compares
 * `place.origin` with `sender.origin`, and drops what the session does not cover.
 * `at` is always `Date.now()` in the page. `sinceStart` in `rules.ts` turns it into time since the remark began.
 */
export type FromPage =
  /** First message of every document, also after it returns from the back-forward cache. Answered with `PageState`. */
  | { type: "here"; place: Place; view: View; top: boolean; late: boolean }
  /** The address, the title or the window size has changed. */
  | { type: "moved"; place: Place; view: View }
  /** The pointer has entered this frame. The worker sends `leave` to the tab's other frames. */
  | { type: "pointer" }
  /** Drawn already, still without a number. Answered with `MarkAnswer`. Boxes are in this frame's coordinates. */
  | { type: "mark"; at: number; how: "picked" | "drawn"; target: Target }
  /** Only while talking: the pointer has rested on this element since `at`. */
  | { type: "rest"; at: number; target: Target }
  | { type: "journey"; steps: Step[]; trouble: Trouble[] }
  | { type: "key"; at: number; key: PageKey }
  /** The answer to a parent frame that measured. See `Measurement.frames`. */
  | { type: "frame"; key: string; from: string };

/**
 * `talk-up` also comes when the window loses focus while the key is held, so the microphone never stays open.
 * What `escape` does is decided by `onEscape` in `rules.ts`, because the last mark may be in another frame.
 */
export type PageKey = "talk-down" | "talk-up" | "escape";

/** What the worker answers. No number means no room for another mark, and the page takes the mark off again. */
export interface Answers {
  here: PageState;
  mark: MarkAnswer;
}
export type MarkAnswer = { number: Mark["number"] | null };

export interface MeasuredMark {
  number: number;
  /** What is marked. */
  box: Box;
  shown: boolean;
  /** Where the page has drawn stroke and number. Whoever draws a mark again must use the same places. */
  drawn?: { stroke: Box; tag: Box };
}

/** The page's answer to `measure`, in the frame's own CSS pixels. */
export interface Measurement {
  origin: string;
  view: View;
  /** Fields and texts that hold secrets. Paint over all of them before the picture goes anywhere. */
  secrets: Box[];
  marks: MeasuredMark[];
  frames: FrameArea[];
}

/**
 * Chrome cannot say which frame an `<iframe>` is. The parent sends `key` into it, and the layer inside passes the key
 * to the worker with the origin it came from. Accept it only when `from` is this measurement's `origin` and the tab is
 * the same. A frame that has not answered within `FRAME_ANSWER_MS` is painted over whole.
 */
export interface FrameArea {
  key: string;
  /** The whole element, border included. */
  box: Box;
  /** Where the frame's own 0,0 lies, and how much larger its pixels are drawn here. */
  inner: { x: number; y: number; scale: number };
}

export const FRAME_ANSWER_MS = 300;
