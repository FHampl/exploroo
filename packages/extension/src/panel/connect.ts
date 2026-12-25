/** The panel's link and host in the extension: one port to the worker, opened again whenever the browser stops it. */
import {
  type FromPanel,
  PANEL_PORT,
  type PanelPage,
  type PanelTab,
  type ToPanel,
} from "../worker/panel-line.js";
import type {
  AnswerTo,
  Capture,
  HubLink,
  LinkStatus,
  PageInfo,
  PageReach,
  PanelHost,
  StartResult,
  TalkResult,
} from "./link.js";
import { safeLink } from "./safe.js";
import { REMARK_FIELD } from "./views/composer.js";

/** Holds a value and tells it to each new listener at once. */
function teller<T>(first: T) {
  let present = first;
  const listeners = new Set<(value: T) => void>();
  return {
    tell(value: T) {
      present = value;
      for (const listener of listeners) listener(value);
    },
    again() {
      for (const listener of listeners) listener(present);
    },
    on(listener: (value: T) => void) {
      listeners.add(listener);
      listener(present);
      return () => void listeners.delete(listener);
    },
  };
}

type Result = StartResult | TalkResult;
type Question = Extract<FromPanel, { id: string }>;
type Heard = Exclude<ToPanel, { type: "answer" }>;

class Line {
  readonly #hear: (message: Heard) => void;
  readonly #open = new Map<string, { question: Question; answer(result: Result): void }>();
  #port: chrome.runtime.Port;
  #windowId: number | undefined;

  constructor(hear: (message: Heard) => void) {
    this.#hear = hear;
    this.#port = this.#connect();
    void chrome.windows.getCurrent().then(({ id }) => {
      this.#windowId = id;
      this.#introduce();
    });
  }

  tell(message: FromPanel): void {
    this.#port.postMessage(message);
  }

  ask(question: Question): Promise<Result> {
    return new Promise((answer) => {
      this.#open.set(question.id, { question, answer });
      this.tell(question);
    });
  }

  #connect(): chrome.runtime.Port {
    const port = chrome.runtime.connect({ name: PANEL_PORT });
    port.onMessage.addListener((message: ToPanel) => this.#take(message));
    port.onDisconnect.addListener(() => this.#reconnect());
    return port;
  }

  #introduce(): void {
    if (this.#windowId !== undefined) this.tell({ type: "open", windowId: this.#windowId });
  }

  /** The browser has stopped the worker. Connecting starts it again. */
  #reconnect(): void {
    // Gone while the extension itself is replaced. This page is about to be closed.
    if (!chrome.runtime?.id) return;
    this.#port = this.#connect();
    this.#introduce();
    for (const [id, { question, answer }] of this.#open) {
      if (question.type === "start") this.tell(question);
      else {
        // Asked again, the microphone would open although nobody presses anything any more.
        this.#open.delete(id);
        answer("listening");
      }
    }
  }

  #take(message: ToPanel): void {
    if (message.type !== "answer") this.#hear(message);
    else {
      this.#open.get(message.id)?.answer(message.result);
      this.#open.delete(message.id);
    }
  }
}

/** Told so that the page's picture can be taken while the person still types. The words themselves stay here. */
function watchTyping(line: Line): { isOver(): void } {
  let isTyping = false;
  document.addEventListener("input", ({ target }) => {
    if (!(target instanceof HTMLTextAreaElement) || target.id !== REMARK_FIELD) return;
    if ((target.value !== "") === isTyping) return;
    isTyping = !isTyping;
    line.tell({ type: "typing", on: isTyping });
  });
  return {
    isOver() {
      isTyping = false;
    },
  };
}

const newId = () => crypto.randomUUID();

/** What the worker says about the line, the point switch, how loud it is and what is said aloud. */
function presence() {
  const status = teller<LinkStatus>("connecting");
  const pointing = teller(false);
  const level = teller(0);
  const saying = teller<string | undefined>(undefined);
  return {
    onStatus: status.on,
    host: { onPointing: pointing.on, onLevel: level.on, onSaying: saying.on },
    take(message: Extract<ToPanel, { type: "status" | "pointing" | "level" | "saying" }>): void {
      if (message.type === "status") status.tell(message.status);
      else if (message.type === "pointing") pointing.tell(message.on);
      else if (message.type === "level") level.tell(message.level);
      else saying.tell(message.text);
    },
  };
}

/**
 * The browser shows its question only when this is the first thing a click does. The hidden document for sound comes with
 * the site and is no question of its own. Having it also tells the worker that a site was allowed (`main.ts`).
 */
const allowSite = (origin: string) =>
  chrome.permissions.request({ permissions: ["offscreen"], origins: [`${origin}/*`] }).catch(() => false);

/** Only a web or file address is opened. */
function openLink(address: string): void {
  const safe = safeLink(address);
  if (safe) void chrome.tabs.create({ url: safe.href });
}

export function connect(): { link: HubLink; host: PanelHost } {
  const present = presence();
  const page = teller<PageInfo | undefined>(undefined);
  // Until the worker has answered, or the panel would open with a warning.
  const reach = teller<PageReach>("inside");
  const capture = teller<Capture | undefined>(undefined);
  const hearers = new Set<Parameters<HubLink["onMessage"]>[0]>();
  let here: PanelPage | undefined;
  let isTalking = false;

  const takePage = ({ page: now, reach: reached }: PanelTab) => {
    here = now;
    reach.tell(reached);
    page.tell(now?.info);
  };

  const takeCapture = (now: Capture | undefined) => {
    isTalking = now?.mode === "voice";
    capture.tell(now);
  };

  const line = new Line((message) => {
    if (message.type === "hub") for (const hear of hearers) hear(message.message);
    else if (message.type === "capture") takeCapture(message.capture);
    else if (message.type === "page") takePage(message);
    else present.take(message);
  });

  const typing = watchTyping(line);
  async function startTalking(about?: AnswerTo): Promise<TalkResult> {
    const result = (await line.ask({ type: "talk", id: newId(), ...(about && { about }) })) as TalkResult;
    // Nothing is open: the microphone was allowed only now, or the button was let go first. Said again, so that the
    // panel does not wait for a second press.
    if (result === "listening" && !isTalking) capture.again();
    return result;
  }

  async function startSession(): Promise<StartResult> {
    if (!here) return "not-here";
    const { tabId, info } = here;
    const { origin } = info.place;
    if (!(await allowSite(origin))) return "refused";
    return (await line.ask({ type: "start", id: newId(), tabId, origin })) as StartResult;
  }

  return {
    link: {
      send: (message) => line.tell({ type: "send", message }),
      onMessage(listener) {
        hearers.add(listener);
        return () => void hearers.delete(listener);
      },
      onStatus: present.onStatus,
    },
    host: {
      ...present.host,
      startSession,
      allowSite,
      stopSession: () => line.tell({ type: "stop" }),
      setPointing: (on) => line.tell({ type: "point", on }),
      startTalking,
      stopTalking: (how) => line.tell({ type: "stop-talking", how }),
      removeMark: (number) => line.tell({ type: "remove-mark", number }),
      clearMarks() {
        typing.isOver();
        line.tell({ type: "clear-marks" });
      },
      keepListening: () => line.tell({ type: "latch" }),
      hush: () => line.tell({ type: "hush" }),
      openLink,
      openShortcuts: () => void chrome.tabs.create({ url: "chrome://extensions/shortcuts" }),
      reconnect: () => line.tell({ type: "reconnect" }),
      onPage: page.on,
      onReach: reach.on,
      onCapture: capture.on,
    },
  };
}
