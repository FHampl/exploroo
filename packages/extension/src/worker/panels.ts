/** The open panels, one for each window. Decisions, approvals and the session's start are taken from here only. */
import type { FromHub, OrderMessage } from "@exploroo/protocol";
import type { AnswerTo, StartResult, TalkResult } from "../panel/link.js";
import type { FromPanel, PanelTab, ToPanel } from "./panel-line.js";

/** What the panels show too. The rest is for the worker alone. */
export type ForPanels = Exclude<FromHub, { type: "need" | "say" | "sound" | "hush" | "cut" | "order" }>;
/** What a panel says that needs no answer. */
export type OtherFromPanel = Exclude<
  FromPanel,
  { type: "open" | "start" | "talk" | "stop-talking" | "latch" }
>;

export interface PanelWork {
  start(tabId: number, origin: string): Promise<StartResult>;
  talk(about: AnswerTo | undefined): Promise<TalkResult>;
  stopTalking(how: "send" | "throw-away"): void;
  /** The press was a tap, so listening stays on. */
  latch(): void;
  /** `beside` is the tab in the panel's own window, when it may be named. */
  take(message: OtherFromPanel, beside: number | undefined): void;
  /** The person does something in this panel, so its own window is the one that counts. */
  use(tabId: number): void;
  /** A panel has come or gone. */
  changed(count: number): void;
  opened(): void;
  pageIn(windowId: number): Promise<PanelTab>;
  /** What every panel must know now, apart from its page. */
  present(): ToPanel[];
}

/** An approval or a setting can be pressed in any window. A remark is about the page beside it, from its sending on. */
function isAboutPage(message: FromPanel): boolean {
  if (message.type === "send") return message.message.type === "remark";
  return message.type === "talk" || message.type === "stop-talking" || message.type === "point";
}

interface Panel {
  port: chrome.runtime.Port;
  windowId?: number;
  /** The tab this panel was last told of. What it sends is about that one. */
  beside?: number | undefined;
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

  /** Many a second and worth nothing a moment later, so not kept like the rest. */
  level(level: number): void {
    for (const { port } of this.#panels) port.postMessage({ type: "level", level } satisfies ToPanel);
  }

  saying(text: string | undefined): void {
    const message: ToPanel = { type: "saying", ...(text !== undefined && { text }) };
    for (const { port } of this.#panels) port.postMessage(message);
  }

  /** Why Exploroo is silent. One line, however many replies it is true of. */
  trouble(text: string): void {
    const line = { type: "reply", from: "exploroo", final: true, aloud: false, problem: true } as const;
    this.say({ ...line, id: "voice-trouble", text });
  }

  /** To one panel only: the one beside this tab, or the only one there is. False when there is none. */
  order(message: OrderMessage, tabId: number | undefined): boolean {
    const all = [...this.#panels];
    const panel = all.find(({ beside }) => beside !== undefined && beside === tabId) ?? all[0];
    if (!panel || (panel.beside !== tabId && all.length > 1)) return false;
    panel.port.postMessage({ type: "hub", message } satisfies ToPanel);
    return true;
  }

  /** Tells every panel what has changed for it. */
  async refresh(): Promise<void> {
    await Promise.all([...this.#panels].map((panel) => this.#refresh(panel)));
  }

  async #refresh(panel: Panel): Promise<void> {
    if (panel.windowId === undefined) return;
    for (const message of this.#work.present()) this.#tell(panel, message);
    const tab = await this.#work.pageIn(panel.windowId);
    panel.beside = tab.page?.tabId;
    this.#tell(panel, { type: "page", ...tab });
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
    if (panel.beside !== undefined && isAboutPage(message)) this.#work.use(panel.beside);
    if (message.type === "talk") {
      panel.isTalking = true;
      return this.#answer(panel, message.id, await this.#work.talk(message.about));
    }
    if (message.type === "latch") return this.#work.latch();
    if (message.type === "stop-talking") {
      panel.isTalking = false;
      return this.#work.stopTalking(message.how);
    }
    this.#work.take(message, panel.beside);
  }
}
