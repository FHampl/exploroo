/** The smallest worker that keeps the wire's promises: one state per tab, one numbering, and a walk through the frames. */
import type { Box } from "@exploroo/protocol";
import { readFromPage, readMeasurement } from "../../src/wire/check.js";
import {
  type Answers,
  FRAME_ANSWER_MS,
  type FrameArea,
  type FromPage,
  type Measurement,
} from "../../src/wire/from-page.js";
import { MOST_MARKS, onEscape, outOfFrame, PAGE_FILES } from "../../src/wire/rules.js";
import type { PageState, RunningState, ToPage } from "../../src/wire/to-page.js";
import { type Look, lookInside } from "./look.js";

export interface Heard {
  frameId: number;
  message: FromPage;
  isAnswered: boolean;
}

/** As if the way to the hub took its time. */
const JOURNEY_MS = 50;

interface Tab {
  state: PageState;
  numbers: number[];
  heard: Heard[];
  /** What a sound layer would never send. */
  refused: unknown[];
  frames: Set<number>;
}

export interface Areas {
  secrets: Box[];
  opaque: Box[];
}

/** Answers to `here` that a test holds back, as a busy browser would. */
let held: (() => void)[] | undefined;

const tabs = new Map<number, Tab>();
const keys = new Map<string, { tabId: number; frameId: number; from: string }>();

function tabFor(id: number): Tab {
  const known = tabs.get(id);
  if (known) return known;
  const fresh: Tab = { state: { on: false }, numbers: [], heard: [], refused: [], frames: new Set() };
  tabs.set(id, fresh);
  return fresh;
}

const ask = (tabId: number, frameId: number, message: ToPage): Promise<unknown> =>
  chrome.tabs.sendMessage(tabId, message, { frameId }).catch(() => undefined);

const tellAll = (tabId: number, message: ToPage, except?: number) =>
  Promise.all([...tabFor(tabId).frames].filter((id) => id !== except).map((id) => ask(tabId, id, message)));

async function change(tabId: number, patch: Partial<RunningState>): Promise<void> {
  const tab = tabFor(tabId);
  if (tab.state.on) tab.state = { ...tab.state, ...patch };
  await tellAll(tabId, { type: "state", state: tab.state });
}

function numberFor(tab: Tab): number | null {
  const next = Math.max(0, ...tab.numbers) + 1;
  if (next > MOST_MARKS) return null;
  tab.numbers.push(next);
  return next;
}

async function takeBack(tabId: number): Promise<void> {
  const tab = tabFor(tabId);
  if (!tab.state.on) return;
  const { talking, pointing } = tab.state;
  const means = onEscape({ talking, pointing, marks: tab.numbers.length });
  if (means === "throw-away") await change(tabId, { talking: false });
  if (means === "stop-pointing") await change(tabId, { pointing: false });
  const last = means === "undo-mark" ? tab.numbers.pop() : undefined;
  if (last) await tellAll(tabId, { type: "remove-mark", number: last });
}

function answer(tabId: number, frameId: number, message: FromPage): Answers[keyof Answers] | undefined {
  const tab = tabFor(tabId);
  if (message.type === "here") {
    if (frameId === 0) tab.frames.clear();
    tab.frames.add(frameId);
    return tab.state;
  }
  if (message.type === "mark") return { number: numberFor(tab) };
  if (message.type === "frame") keys.set(message.key, { tabId, frameId, from: message.from });
  if (message.type === "pointer") void tellAll(tabId, { type: "leave" }, frameId);
  if (message.type === "key" && message.key === "escape") void takeBack(tabId);
  if (message.type === "key" && message.key !== "escape")
    void change(tabId, { talking: message.key === "talk-down" });
  return undefined;
}

chrome.runtime.onMessage.addListener((raw, { tab, frameId = 0 }, reply) => {
  const id = tab?.id;
  if (id === undefined) return undefined;
  const message = readFromPage(raw);
  if (!message) tabFor(id).refused.push(raw);
  else {
    const heard: Heard = { frameId, message, isAnswered: false };
    tabFor(id).heard.push(heard);
    const answered = answer(id, frameId, message);
    if (message.type === "journey") {
      setTimeout(() => {
        heard.isAnswered = true;
        reply();
      }, JOURNEY_MS);
      return true;
    }
    if (answered && held && message.type === "here") {
      held.push(() => reply(answered));
      return true;
    }
    if (answered) reply(answered);
  }
  return undefined;
});

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Only a key that came from the parent's own origin counts, or a frame could hand its key to another one. */
async function frameFor({ key }: FrameArea, tabId: number, origin: string): Promise<number | undefined> {
  const until = Date.now() + FRAME_ANSWER_MS;
  while (!keys.has(key) && Date.now() < until) await pause(10);
  const found = keys.get(key);
  return found?.tabId === tabId && found.from === origin ? found.frameId : undefined;
}

async function areas(tabId: number, frameId = 0): Promise<Areas | undefined> {
  const own = readMeasurement(await ask(tabId, frameId, { type: "measure" }));
  if (!own) return undefined;
  const all: Areas = { secrets: [...own.secrets], opaque: [] };
  for (const frame of own.frames) {
    const childId = await frameFor(frame, tabId, own.origin);
    const child = childId === undefined ? undefined : await areas(tabId, childId);
    if (!child) all.opaque.push(frame.box);
    all.secrets.push(...(child?.secrets ?? []).map((box) => outOfFrame(box, frame.inner)));
    all.opaque.push(...(child?.opaque ?? []).map((box) => outOfFrame(box, frame.inner)));
  }
  return all;
}

const SCRIPT_ID = "errors";
const MATCHES = ["http://localhost/*", "http://127.0.0.1/*", "http://plain.test/*"];

/** As the wire asks: the script in the page's own world exists only while a session is on. */
async function registerErrors(isOn: boolean): Promise<void> {
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (registered.length > 0 === isOn) return;
  if (!isOn) return chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  await chrome.scripting.registerContentScripts([
    {
      id: SCRIPT_ID,
      js: [PAGE_FILES.errors],
      matches: MATCHES,
      world: "MAIN",
      runAt: "document_start",
      allFrames: true,
    },
  ]);
}

const inject = (tabId: number, file: string, world: "MAIN" | "ISOLATED") =>
  chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: [file], world });

export const harness = {
  areas,
  ask,
  change,
  tellAll,
  async newestTab(): Promise<number> {
    return Math.max(...(await chrome.tabs.query({})).map((tab) => tab.id ?? 0));
  },
  async start(tabId: number, state: RunningState): Promise<void> {
    await registerErrors(true);
    tabFor(tabId).state = state;
    if (tabFor(tabId).frames.size === 0) return;
    await tellAll(tabId, { type: "state", state });
    await inject(tabId, PAGE_FILES.errors, "MAIN");
  },
  async stop(tabId: number): Promise<void> {
    await registerErrors(false);
    tabFor(tabId).state = { on: false };
    await tellAll(tabId, { type: "state", state: { on: false } });
  },
  /** What has arrived by the time the page says that everything has. */
  async flush(tabId: number, frameId = 0): Promise<{ answer: unknown; journeys: Heard[] }> {
    const answer = await ask(tabId, frameId, { type: "flush" });
    const journeys = tabFor(tabId).heard.filter(({ message }) => message.type === "journey");
    return { answer, journeys: structuredClone(journeys) };
  },
  holdHere(): void {
    held = [];
  },
  heldCount: () => held?.length ?? 0,
  release(): void {
    for (const answerNow of held ?? []) answerNow();
    held = undefined;
  },
  injectLate: (tabId: number) => inject(tabId, PAGE_FILES.layer, "ISOLATED"),
  heard: (tabId: number) => tabFor(tabId).heard,
  refused: (tabId: number) => tabFor(tabId).refused,
  async measure(tabId: number, frameId = 0): Promise<Measurement | undefined> {
    return readMeasurement(await ask(tabId, frameId, { type: "measure" }));
  },
  async look(tabId: number): Promise<{ frameId: number; look: Look }[]> {
    const target = { tabId, allFrames: true };
    const found = await chrome.scripting.executeScript({ target, func: lookInside });
    return found.flatMap(({ frameId, result }) => (result ? [{ frameId, look: result as Look }] : []));
  },
};

export type Harness = typeof harness;
Object.assign(globalThis, { harness });
