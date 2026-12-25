/** What the panel needs from outside: the line to the hub, and the few things only the worker can do in the browser. */
import type { FromHub, FromSurface, Mark, Place, View } from "@exploroo/protocol";

export type LinkStatus = "connecting" | "connected" | "hub-missing" | "lost";

/** Messages arrive already checked against `FromHub`. A new listener is told the present status at once. */
export interface HubLink {
  send(message: FromSurface): void;
  onMessage(listener: (message: FromHub) => void): () => void;
  onStatus(listener: (status: LinkStatus) => void): () => void;
}

/** The page in the current tab, also when it could be added. Absent when it is hidden or nothing can run there. */
export interface PageInfo {
  place: Place;
  view: View;
}

/** What can be done in the tab in front. */
export type PageReach =
  /** Off: a session can start here. On: this tab is in the session. */
  | "inside"
  /** On: a site or a tab outside the session. `startSession` adds it and keeps the session. */
  | "addable"
  /** A web page whose address the browser hides until the person presses the Exploroo icon on it. */
  | "needs-icon"
  /** A browser page or a file. Nothing can run here. */
  | "nothing";

/** The remark being made right now: spoken, or typed while pointing. */
export interface Capture {
  mode: "voice" | "text";
  /** Set for a spoken remark. The worker names it and sends it. The panel names and sends a typed one. */
  remarkId?: string;
  startedAt: number;
  marks: Mark[];
  /** Whether the microphone has picked anything up yet. */
  hearing: boolean;
  /** Listening stays on. `startedAt` is then when it was turned on. */
  handsFree?: boolean;
}

export type AnswerTo = { kind: "ask" | "draft"; id: string };
export type StartResult = "started" | "refused" | "not-here";
export type TalkResult = "listening" | "microphone-refused";

/**
 * The browser's side of the panel. Every listener is told the present value at once.
 * `startSession` and `startTalking` are called inside the person's click or key press.
 */
export interface PanelHost {
  /** Asks for the site's permission when it is missing, then starts, or adds the site and tab to the running session. */
  startSession(): Promise<StartResult>;
  /** The browser asks the person whether Exploroo may see this site. False when they said no. Called inside the click. */
  allowSite(origin: string): Promise<boolean>;
  stopSession(): void;
  setPointing(on: boolean): void;
  /** Marks placed before the press move into the spoken remark. Opens the microphone and sends the remark's messages. `stopTalking` may come before this has resolved. */
  startTalking(about?: AnswerTo): Promise<TalkResult>;
  stopTalking(how: "send" | "throw-away"): void;
  /** Takes one mark off the page and off the capture. */
  removeMark(number: number): void;
  /** The typed remark was sent or dropped. Its marks leave the page once their pictures are taken. */
  clearMarks(): void;
  openLink(address: string): void;
  /** The talk button was tapped, so listening stays on. */
  keepListening(): void;
  /** How loud the person is now, from 0 to 1. */
  onLevel(listener: (level: number) => void): () => void;
  /** Told with each sentence Exploroo begins to say aloud, and with nothing when it is silent again. */
  onSaying(listener: (text: string | undefined) => void): () => void;
  /** Stops the voice. */
  hush(): void;
  openShortcuts(): void;
  /** Tries the hub again now. */
  reconnect(): void;
  /** Told just before `onPage`. "inside" until the first answer, so nothing is claimed too early. */
  onReach(listener: (reach: PageReach) => void): () => void;
  onPage(listener: (page: PageInfo | undefined) => void): () => void;
  onPointing(listener: (on: boolean) => void): () => void;
  onCapture(listener: (capture: Capture | undefined) => void): () => void;
}
