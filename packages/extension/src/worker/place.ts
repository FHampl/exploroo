/** The page in a tab as the browser knows it, cleaned the same way the in-page layer cleans it. */
import type { Place, View } from "@exploroo/protocol";
import { bareAddress, hideAlso, safeText } from "../page/redact/scrub.js";
import { within } from "./pages.js";
import { originOf } from "./sites.js";

/** Nothing when the browser does not tell us the address, which is so for every site without permission. */
export function placeOfTab({ url, title }: chrome.tabs.Tab, mask: string[]): Place | undefined {
  const origin = originOf(url);
  if (!origin || !url) return undefined;
  hideAlso(mask);
  return { origin, address: bareAddress(url), title: safeText(title ?? "", 300) };
}

/** When the page does not say itself how large it is drawn. */
export const viewOfTab = ({ width, height }: chrome.tabs.Tab): View => ({
  width: width ?? 0,
  height: height ?? 0,
  scale: 1,
});

export async function viewIn(tabId: number): Promise<View | undefined> {
  const work = chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: () => ({ width: innerWidth, height: innerHeight, scale: devicePixelRatio }),
  });
  return (await within(1000, work))?.[0]?.result ?? undefined;
}

/** Whether a tab without an address is a page we may ask for. The browser says so only in its reason to refuse. */
export function isWebPage(tabId: number): Promise<boolean> {
  return chrome.scripting.executeScript({ target: { tabId }, func: () => true }).then(
    () => true,
    (error: unknown) => /must request permission/i.test(String(error)),
  );
}
