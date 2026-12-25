/** What the panel and the worker say to each other over one port. Both ends are our own pages. */
import type { FromHub, FromSurface } from "@exploroo/protocol";
import type {
  AnswerTo,
  Capture,
  LinkStatus,
  PageInfo,
  PageReach,
  StartResult,
  TalkResult,
} from "../panel/link.js";

export const PANEL_PORT = "panel";

/** What the tab in the panel's own window is to the session, and its page when it may be named. */
export interface PanelTab {
  reach: PageReach;
  page?: PanelPage;
}

/** The page in the panel's own window, with what the panel needs to ask for its permission. */
export interface PanelPage {
  info: PageInfo;
  tabId: number;
}

export type FromPanel =
  /** First message on every port. */
  | { type: "open"; windowId: number }
  | { type: "send"; message: FromSurface }
  | { type: "start"; id: string; tabId: number; origin: string }
  | { type: "stop" }
  | { type: "point"; on: boolean }
  | { type: "talk"; id: string; about?: AnswerTo }
  | { type: "stop-talking"; how: "send" | "throw-away" }
  /** The talk button was tapped, so listening stays on. */
  | { type: "latch" }
  | { type: "remove-mark"; number: number }
  | { type: "clear-marks" }
  /** The first letter of a remark, or its last one was taken out again. */
  | { type: "typing"; on: boolean }
  /** Exploroo is to stop speaking. */
  | { type: "hush" }
  | { type: "reconnect" };

export type ToPanel =
  | { type: "hub"; message: FromHub }
  | { type: "status"; status: LinkStatus }
  | ({ type: "page" } & PanelTab)
  | { type: "pointing"; on: boolean }
  | { type: "capture"; capture?: Capture }
  | { type: "level"; level: number }
  /** The sentence that is being said aloud, or none any more. */
  | { type: "saying"; text?: string }
  | { type: "answer"; id: string; result: StartResult | TalkResult };
