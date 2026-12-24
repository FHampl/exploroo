/** What pages and panels are shown, worked out from what is true now. Told only where it has changed. */
import type { StateMessage } from "@exploroo/protocol";
import type { Capture } from "../panel/link.js";
import type { PageState, RunningState } from "../wire/to-page.js";
import type { Kept, KeptCapture } from "./memory.js";
import { tellTab } from "./pages.js";
import type { PanelPage, ToPanel } from "./panel-line.js";
import { placeOfTab, viewOfTab } from "./place.js";

type Told = Pick<StateMessage, "state" | "waiting"> | undefined;

/** The page says "listening" only while the microphone is open. The hub notices a little later. */
function signOf(capture: KeptCapture | undefined, told: Told): RunningState["sign"] {
  const waiting = told?.waiting ?? 0;
  if (capture?.mode === "voice" && capture.phase === "open") return { state: "listening", waiting };
  const state = told?.state ?? "on";
  return { state: state === "off" || state === "listening" ? "on" : state, waiting };
}

export function pageStateOf(kept: Readonly<Kept>, told: Told): PageState {
  const { session, sites, readValues, mask, pointing, capture } = kept;
  if (!session) return { on: false };
  const talking = capture?.mode === "voice" && capture.phase !== "ending";
  return {
    on: true,
    sites,
    readValues,
    mask,
    pointing: pointing || talking,
    talking,
    sign: signOf(capture, told),
  };
}

/** A spoken remark is shown once the microphone is open, and no longer than it is. */
export function captureOf({ capture }: Readonly<Kept>): Capture | undefined {
  if (!capture) return undefined;
  const { mode, key, startedAt, marks, hearing, phase } = capture;
  if (mode === "text") return { mode, startedAt, marks, hearing };
  return phase === "open" ? { mode, remarkId: key, startedAt, marks, hearing } : undefined;
}

export function presentFor(kept: Readonly<Kept>): ToPanel[] {
  const capture = captureOf(kept);
  return [
    { type: "pointing", on: kept.pointing },
    { type: "capture", ...(capture && { capture }) },
  ];
}

/** The page a panel may speak about: during a session only one of the session, before it any the browser names. */
export async function pageIn(windowId: number, kept: () => Readonly<Kept>): Promise<PanelPage | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, windowId }).catch(() => []);
  if (tab?.id === undefined) return undefined;
  const { session, mask } = kept();
  if (session) {
    const known = session.tabs.find(({ id }) => id === tab.id);
    if (!known?.place || !known.view) return undefined;
    return { tabId: tab.id, info: { place: known.place, view: known.view } };
  }
  const place = placeOfTab(tab, mask);
  return place && { tabId: tab.id, info: { place, view: viewOfTab(tab) } };
}

export class PageTeller {
  readonly #told = new Map<number, string>();

  tell(tabIds: readonly number[], state: PageState): void {
    const text = JSON.stringify(state);
    for (const id of [...this.#told.keys()]) if (!tabIds.includes(id)) this.#told.delete(id);
    for (const id of tabIds) {
      if (this.#told.get(id) === text) continue;
      this.#told.set(id, text);
      void tellTab(id, { type: "state", state });
    }
  }
}
