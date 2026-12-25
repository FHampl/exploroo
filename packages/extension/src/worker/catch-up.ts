/** Sends the hub what pages and the browser still hold back, so that no remark overtakes what happened before it. */
import type { Memory } from "./memory.js";
import { askFrame, framesOf, within } from "./pages.js";
import type { Requests } from "./requests.js";

/** A page that is busy or gone may cost a remark this much and no more. */
const LONGEST_MS = 400;

async function askPages(tabId: number): Promise<void> {
  const frames = await framesOf(tabId);
  await Promise.all(frames.map(({ frameId }) => askFrame({ tabId, frameId }, { type: "flush" })));
}

/** Asked just before a remark ends. The pages come first, because their clicks caused the requests. */
export async function catchUp(memory: Memory, requests: Requests): Promise<void> {
  const { session } = memory.now;
  if (!session) return;
  await within(LONGEST_MS, askPages(session.currentTab));
  requests.flush();
}
