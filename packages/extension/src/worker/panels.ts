/** The open panels, one for each window. Decisions, approvals and the session's start are taken from here only. */
import type { FromHub } from "@exploroo/protocol";
import type { AnswerTo, StartResult, TalkResult } from "../panel/link.js";
import type { FromPanel, PanelPage, ToPanel } from "./panel-line.js";

/** What a panel says that needs no answer. */
export type OtherFromPanel = Exclude<FromPanel, { type: "open" | "start" | "talk" | "stop-talking" }>;

export interface PanelWork {
  start(tabId: number, origin: string): Promise<StartResult>;
  talk(about: AnswerTo | undefined): Promise<TalkResult>;
  stopTalking(how: "send" | "throw-away"): void;
  take(message: OtherFromPanel): void;
  /** A panel has come or gone. */
  changed(count: number): void;
  opened(): void;
  pageIn(windowId: number): Promise<PanelPage | undefined>;
  /** What every panel must know now, apart from its page. */
  present(): ToPanel[];
}

interface Panel {
  port: chrome.runtime.Port;
  windowId?: number;
  /** The last message of each kind, so that nothing is told twice. */
  told: Map<ToPanel["type"], string>;
  isTalking: boolean;
}

export class Panels {
  readonly #work: PanelWork;
  readonly #panels = new Set<Panel>();

  constructor(work: PanelWork) {
    this.#work = work;
  }

  attach(port: chrome.runtime.Port, ready: Promise<void>): void {
    const panel: Panel = { port, told: new Map(), isTalking: false };
    this.#panels.add(panel);
    port.onMessage.addListener((message: FromPanel) => {
      void ready.then(() => this.#take(panel, message));
    });
    port.onDisconnect.addListener(() => {
      this.#panels.delete(panel);
      // Nobody is left to let go of the button.
      if (panel.isTalking) this.#work.stopTalking("send");
      this.#work.changed(this.#panels.size);
    });
    this.#work.changed(this.#panels.size);
  }

  say(message: FromHub): void {
    for (const { port } of this.#panels) port.postMessage({ type: "hub", message } satisfies ToPanel);
  }

  /** Tells every panel what has changed for it. */
  async refresh(): Promise<void> {
    await Promise.all([...this.#panels].map((panel) => this.#refresh(panel)));
  }

  async #refresh(panel: Panel): Promise<void> {
    if (panel.windowId === undefined) return;
    for (const message of this.#work.present()) this.#tell(panel, message);
    const page = await this.#work.pageIn(panel.windowId);
    this.#tell(panel, { type: "page", ...(page && { page }) });
  }

  #tell(panel: Panel, message: ToPanel): void {
    const text = JSON.stringify(message);
    if (!this.#panels.has(panel) || panel.told.get(message.type) === text) return;
    panel.told.set(message.type, text);
    panel.port.postMessage(message);
  }

  #answer(panel: Panel, id: string, result: StartResult | TalkResult): void {
    if (this.#panels.has(panel)) panel.port.postMessage({ type: "answer", id, result } satisfies ToPanel);
  }

  async #take(panel: Panel, message: FromPanel): Promise<void> {
    if (message.type === "open") {
      panel.windowId = message.windowId;
      this.#work.opened();
      return this.#refresh(panel);
    }
    if (message.type === "start")
      return this.#answer(panel, message.id, await this.#work.start(message.tabId, message.origin));
    if (message.type === "talk") {
      panel.isTalking = true;
      return this.#answer(panel, message.id, await this.#work.talk(message.about));
    }
    if (message.type === "stop-talking") {
      panel.isTalking = false;
      return this.#work.stopTalking(message.how);
    }
    this.#work.take(message);
  }
}
