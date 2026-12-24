/** Tells who is speaking. A page's content script and our own pages use the same calls, and only the browser knows which. */

type Sender = chrome.runtime.MessageSender;

/** One of our own documents. The browser fills in `origin` and `url`, a page cannot. */
export function isOwnPage(sender: Sender | undefined, file: string): boolean {
  if (sender?.id !== chrome.runtime.id || !sender.url) return false;
  const url = URL.parse(sender.url);
  return (
    url !== null && url.origin === new URL(chrome.runtime.getURL("")).origin && url.pathname === `/${file}`
  );
}

export interface PageSender {
  tabId: number;
  frameId: number;
  origin: string;
}

/** Our layer inside a web page. */
export function pageOf({ id, tab, frameId, origin }: Sender): PageSender | undefined {
  if (id !== chrome.runtime.id || tab?.id === undefined || frameId === undefined || !origin) return undefined;
  return /^https?:/.test(origin) ? { tabId: tab.id, frameId, origin } : undefined;
}
