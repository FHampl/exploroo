/** What the worker tells the in-page layer, with `chrome.tabs.sendMessage(tabId, message, { frameId })`. */
import type { Kind, StateName, Target } from "@exploroo/protocol";
import type { Measurement } from "./from-page.js";

/**
 * The whole truth for one frame, sent whenever any of it changes and as the answer to `here`. The page converges on
 * the newest one, so a lost or a repeated message does no harm.
 */
export type PageState = { on: false } | RunningState;

export interface RunningState {
  on: true;
  /** Origins the session covers. A frame of another origin stays off, whatever `on` says. */
  sites: string[];
  /** Origins where values of ordinary fields may be read. Secret fields are never read. */
  readValues: string[];
  /** The person's own strings to hide, from `settings.privacy.mask`. `*` stands for a run without a space. */
  mask: string[];
  /** Clicks make marks and the app does not see them. Keep it on while talking, or a click reaches the app. */
  pointing: boolean;
  /** The page reports rests while this is on. */
  talking: boolean;
  /** The microphone stays on while the person uses the app, so Escape stays the app's. */
  handsFree: boolean;
  /** Drawn in the top frame only. */
  sign: { state: Exclude<StateName, "off">; waiting: number };
}

export type ToPage =
  | { type: "state"; state: PageState }
  /** The pointer is in another frame now. */
  | { type: "leave" }
  | { type: "remove-mark"; number: number }
  | { type: "clear-marks" }
  /** The AI has said what it is. Until then a mark is a red circle. */
  | { type: "mark-kind"; number: number; kind: Kind }
  /** Send what is still held of the path and the trouble. Ask it before a remark ends, or it overtakes the last click. */
  | { type: "flush" }
  /**
   * For a picture: hides the state sign, the outline and its name, and shows them again. Only the person's marks stay.
   * Ask every frame, because the outline is in the one with the pointer. Without `shown: true` all return after 5 s.
   */
  | { type: "sign"; shown: boolean }
  | { type: "measure" }
  | { type: "outline" }
  | { type: "element"; number: number };

/** What the page answers. The other messages have no answer. `element` is null in frames without that mark. */
export interface PageAnswers {
  /** Comes after the worker has answered every `journey` sent so far. At once in a frame that is off. */
  flush: true;
  /** Comes when what is hidden is off the screen. At once for `shown: true`, and in a frame that is off. */
  sign: true;
  measure: Measurement;
  outline: string[];
  element: Target | null;
}
