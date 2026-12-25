/** Entry of the extension's worker. The browser stops it at any time, so every listener is added in the first turn. */
import { MIC_PAGE, MIC_PORT } from "../offscreen/mic-line.js";
import { WELCOME_PAGE, WELCOME_PORT } from "../welcome/line.js";
import { PANEL_PORT } from "./panel-line.js";
import { Parts } from "./parts.js";
import { isOwnPage, pageOf } from "./senders.js";

const PANEL_PAGE = "panel.html";

const parts = new Parts();
const { memory, session, panels, talk, microphone, welcome, requests, pages, orders } = parts;
const ready = Promise.all([memory.ready, parts.album.ready]).then(() => undefined);

/** The panel must open within the click itself. The same click lets us take pictures of this page. */
function openPanel(tab: chrome.tabs.Tab | undefined): void {
  if (tab) void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  void ready.then(() => panels.refresh());
}

chrome.action.onClicked.addListener(openPanel);
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "open-panel") openPanel(tab);
  if (command === "toggle-talk")
    void ready.then(() => {
      if (tab?.id !== undefined) session.use(tab.id);
      talk.toggle();
    });
});

chrome.runtime.onConnect.addListener((port) => {
  const { name, sender } = port;
  if (name === PANEL_PORT && isOwnPage(sender, PANEL_PAGE)) panels.attach(port, ready);
  else if (name === MIC_PORT && isOwnPage(sender, MIC_PAGE)) microphone.attach(port);
  else if (name === WELCOME_PORT && isOwnPage(sender, WELCOME_PAGE))
    welcome.attach(port, () => memory.now.session?.currentTab);
  else port.disconnect();
});

chrome.runtime.onMessage.addListener((raw: unknown, sender, reply: (answer: unknown) => void) => {
  const from = pageOf(sender);
  if (!from) return undefined;
  void ready.then(() => pages.take(raw, from)).then(reply, () => reply(undefined));
  return true;
});

chrome.tabs.onCreated.addListener((tab) => void ready.then(() => session.opened(tab)));
chrome.tabs.onRemoved.addListener((tabId) => void ready.then(() => session.closed(tabId)));
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void ready.then(() => {
    session.use(tabId);
    return panels.refresh();
  });
});
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  void ready.then(async () => {
    const [tab] = await chrome.tabs.query({ active: true, windowId }).catch(() => []);
    if (tab?.id !== undefined) session.use(tab.id);
  });
});
chrome.tabs.onUpdated.addListener((tabId, { status, url, title, audible }) => {
  if (audible === false) orders.silent();
  if (status === undefined && url === undefined && title === undefined) return;
  void ready.then(() => session.look(tabId)).then(() => panels.refresh());
});
chrome.permissions.onAdded.addListener(() => void ready.then(() => session.refreshSites()));
chrome.permissions.onRemoved.addListener(() => void ready.then(() => session.refreshSites()));

// Added in the first turn too, or the request that woke the worker would be missed. Before any site is allowed the browser
// calls it an error, and only `offscreen`, which comes with the first site, says so without a wait.
if (chrome.offscreen) requests.listen();

void ready.then(async () => {
  if (!memory.now.session) requests.stop();
  parts.show();
  await talk.resume();
});
