/** Talks to the in-page layer of a tab, and puts it into frames that were open before the site was allowed. */
import { PAGE_FILES } from "../wire/rules.js";
import type { PageAnswers, PageState, ToPage } from "../wire/to-page.js";

export interface FrameAt {
  tabId: number;
  frameId: number;
}

const ANSWER_MS = 1500;
const SIGN_MS = 300;

/** `undefined` when it takes longer or fails. */
export function within<T>(ms: number, work: Promise<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    work.then(resolve, () => resolve(undefined)).finally(() => clearTimeout(timer));
  });
}

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The answer is unchecked: read it with `wire/check.ts`. */
export function askFrame({ tabId, frameId }: FrameAt, message: ToPage & { type: keyof PageAnswers }) {
  return within<unknown>(ANSWER_MS, chrome.tabs.sendMessage(tabId, message, { frameId }));
}

/** The sign and the outline of one frame. One that does not answer soon has them in the picture, better than none. */
export async function showSign({ tabId, frameId }: FrameAt, shown: boolean): Promise<void> {
  await within(
    SIGN_MS,
    chrome.tabs.sendMessage(tabId, { type: "sign", shown } satisfies ToPage, { frameId }),
  );
}

/** Ends when the frame has done it, so that what is sent next cannot overtake it. */
export async function tellFrame({ tabId, frameId }: FrameAt, message: ToPage): Promise<void> {
  await within(ANSWER_MS, chrome.tabs.sendMessage(tabId, message, { frameId }));
}

export async function tellTab(tabId: number, message: ToPage): Promise<void> {
  await within(ANSWER_MS, chrome.tabs.sendMessage(tabId, message));
}

/** Every frame the extension may look into, with its origin. */
export async function framesOf(tabId: number): Promise<{ frameId: number; origin: string }[]> {
  const work = chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    // Not when they have loaded, because a slow one would hold up all the others.
    injectImmediately: true,
    func: () => globalThis.origin,
  });
  const results = (await within(ANSWER_MS, work)) ?? [];
  return results.map(({ frameId, result }) => ({ frameId, origin: String(result) }));
}

async function hasLayer(tabId: number, frameId: number, state: PageState): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "state", state }, { frameId });
    return true;
  } catch {
    return false;
  }
}

/** Starts the layer in an open page. Two layers in one frame would draw everything twice, so each frame is asked first. */
export async function wakeTab(tabId: number, sites: string[], state: PageState): Promise<void> {
  const frames = (await framesOf(tabId)).filter(({ origin }) => sites.includes(origin));
  if (frames.length === 0) return;
  const inject = (frameIds: number[], file: string, world: "ISOLATED" | "MAIN") =>
    chrome.scripting
      .executeScript({ target: { tabId, frameIds }, files: [file], world })
      .catch(() => undefined);
  await Promise.all(
    frames.map(async ({ frameId }) => {
      if (!(await hasLayer(tabId, frameId, state))) await inject([frameId], PAGE_FILES.layer, "ISOLATED");
    }),
  );
  await inject(
    frames.map(({ frameId }) => frameId),
    PAGE_FILES.errors,
    "MAIN",
  );
}
