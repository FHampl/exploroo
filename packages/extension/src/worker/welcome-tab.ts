/** Opens the tab that asks for the microphone, since a panel cannot, and brings the person back to the app after. */
import { type FromWelcome, WELCOME_PAGE } from "../welcome/line.js";

export class WelcomeTab {
  #tabId: number | undefined;
  #answer = (_granted: boolean) => {};

  /** Ends with the answer. Closing the tab counts as a no. */
  async ask(): Promise<boolean> {
    this.#answer(false);
    const answered = new Promise<boolean>((resolve) => {
      this.#answer = resolve;
    });
    if (this.#tabId !== undefined && (await chrome.tabs.get(this.#tabId).catch(() => undefined)))
      await chrome.tabs.update(this.#tabId, { active: true });
    else this.#tabId = (await chrome.tabs.create({ url: WELCOME_PAGE })).id;
    return answered;
  }

  attach(port: chrome.runtime.Port, back: () => number | undefined): void {
    const { sender } = port;
    port.onMessage.addListener((message: FromWelcome) => {
      if (message.type === "answer") return this.#answer(message.granted);
      const tabId = back();
      if (tabId !== undefined) void chrome.tabs.update(tabId, { active: true }).catch(() => undefined);
      if (sender?.tab?.id !== undefined) void chrome.tabs.remove(sender.tab.id);
    });
    port.onDisconnect.addListener(() => {
      if (sender?.tab?.id !== this.#tabId) return;
      this.#tabId = undefined;
      this.#answer(false);
    });
  }
}
