/** Puts the worker together. After every change it shows pages, panels and the hub's line what is true now. */
import {
  type Abilities,
  type Decision,
  type FromHub,
  type FromSurface,
  NATIVE_HOST,
  type StateMessage,
} from "@exploroo/protocol";
import { bareAddress } from "../page/redact/scrub.js";
import { Afterwards } from "./after.js";
import { Album } from "./album.js";
import { Camera, type InFront, REASONS } from "./camera.js";
import { catchUp } from "./catch-up.js";
import { COLOURS } from "./colours.js";
import { Decisions } from "./decisions.js";
import { Floor } from "./floor.js";
import { Frames } from "./frames.js";
import { FromPages } from "./from-page.js";
import { HubLine } from "./hub-line.js";
import { type Desk, MarkKeeper } from "./marks.js";
import { Memory } from "./memory.js";
import { Microphone } from "./microphone.js";
import { Needs } from "./needs.js";
import { showSign } from "./pages.js";
import { pack, unpack } from "./paint.js";
import { type OtherFromPanel, Panels } from "./panels.js";
import { Requests } from "./requests.js";
import { Session, type SessionParts } from "./session.js";
import type { Store } from "./shelf.js";
import { PageTeller, pageIn, pageStateOf, presentFor } from "./show.js";
import { originOf } from "./sites.js";
import { SpokenOrders } from "./spoken-orders.js";
import { Talk } from "./talk.js";
import { type SayMessage, Voice } from "./voice.js";
import { WelcomeTab } from "./welcome-tab.js";

/** Set by build.mjs. A test build speaks without a sound. */
declare const IS_MUTED: boolean;

const ABILITIES: Abilities = { console: true, network: true, picture: true, outline: true, microphone: true };

function hello(): FromSurface {
  const name = /Edg\//.test(navigator.userAgent) ? "Edge" : "Chrome";
  return { type: "hello", version: 1, surface: { kind: "browser", name, abilities: ABILITIES } };
}

/** Pictures only of a covered page of the session, and only while its tab is in front. */
async function mayShoot(memory: Memory, tabId: number): Promise<InFront | { reason: string }> {
  const { session, sites } = memory.now;
  if (!session) return { reason: REASONS.off };
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  const origin = originOf(tab?.url);
  const isOurs = session.tabs.some(({ id }) => id === tabId);
  if (!tab || !origin || !isOurs || !sites.includes(origin)) return { reason: REASONS.notHere };
  return tab.active
    ? { windowId: tab.windowId, address: bareAddress(tab.url ?? "") }
    : { reason: REASONS.notInFront };
}

export class Parts {
  readonly memory = new Memory(chrome.storage.session, () => this.show());
  readonly album = new Album(chrome.storage.session as Store, { pack, unpack });
  readonly requests: Requests;
  readonly microphone: Microphone;
  readonly welcome = new WelcomeTab();
  readonly #floor = new Floor({
    speaking: (on) => this.microphone.speaking(on),
    show: (text) => this.panels.saying(text),
  });
  readonly voice = new Voice({
    tts: chrome.tts,
    isMuted: IS_MUTED,
    isTalking: () => this.#floor.isTalking(),
    saying: (text) => this.#floor.saying(text),
    // biome-ignore lint/suspicious/noConsole: the only place that can say why a reply was silent
    log: (problem) => console.warn(problem),
  });
  readonly session: Session;
  readonly talk: Talk;
  readonly pages: FromPages;
  readonly panels: Panels;
  readonly hub: HubLine;
  readonly #marks: MarkKeeper;
  readonly #after: Afterwards;
  readonly #needs: Needs;
  readonly #decisions = new Decisions({
    send: (decision) => this.hub.send(decision),
    tell: (reply) => this.panels.say(reply),
  });
  readonly orders = new SpokenOrders({
    tabs: chrome.tabs,
    show: (order) => this.panels.order(order, this.memory.now.session?.currentTab),
    send: (decision) => this.hub.send(decision),
  });
  readonly #pageTeller = new PageTeller();
  /** The last state of the hub. Only shown, never decided from. */
  #told: StateMessage | undefined;
  #panelCount = 0;

  constructor() {
    const { memory } = this;
    this.hub = new HubLine({
      open: () => chrome.runtime.connectNative(NATIVE_HOST),
      problem: () => chrome.runtime.lastError?.message ?? "",
      hello,
      hear: (message) => this.#hear(message),
      status: (status) => {
        if (status !== "connected") this.#decisions.lost();
        void this.panels.refresh();
      },
      welcomed: (state) => {
        this.#decisions.connected();
        this.session.welcomed(state);
      },
    });
    const frames = new Frames(() => memory.now.sites);
    const camera = new Camera({
      mayShoot: (tabId) => mayShoot(memory, tabId),
      look: (tabId) => frames.look(tabId),
      capture: (windowId) => chrome.tabs.captureVisibleTab(windowId, { format: "png" }),
      showSign,
      colours: COLOURS,
    });
    const desk: Desk = {
      memory,
      hub: this.hub,
      frames,
      camera,
      album: this.album,
      catchUp: () => catchUp(memory, this.requests),
    };
    this.#marks = new MarkKeeper(desk);
    this.#after = new Afterwards(desk, this.#marks);
    this.#needs = new Needs(desk);
    this.microphone = new Microphone({
      audio: (key, sequence, samples) => this.talk.audio(key, sequence, samples),
      heard: (key) => this.talk.heard(key),
      level: (key, level) => this.talk.level(key, level),
      interrupted: () => this.voice.hush(),
    });
    this.requests = new Requests({
      isOurs: async (tabId) => {
        await memory.ready;
        return memory.now.session?.tabs.some(({ id, place }) => id === tabId && place) === true;
      },
      report: (trouble) => this.hub.send({ type: "journey", steps: [], trouble }),
    });
    const askForMicrophone = () => this.welcome.ask();
    const talking = {
      ...desk,
      marks: this.#marks,
      microphone: this.microphone,
      voice: this.voice,
      askForMicrophone,
      level: (level: number) => {
        this.#floor.level(level);
        this.panels.level(level);
      },
    };
    this.talk = new Talk(talking);
    const language = () => this.#told?.overview.voice.language ?? "en";
    const pageState = () => pageStateOf(memory.now, this.#told);
    const parts: SessionParts = { ...talking, talk: this.talk, requests: this.requests, pageState, language };
    this.session = new Session(parts);
    this.pages = new FromPages({ ...parts, session: this.session });
    this.panels = this.#makePanels();
  }

  /** Everything shown follows from what is true now, so nothing has to remember to say it. */
  show(): void {
    const { session } = this.memory.now;
    this.hub.want(this.#panelCount > 0 || session !== undefined);
    this.#pageTeller.tell(
      (session?.tabs ?? []).flatMap(({ id, place }) => (place ? [id] : [])),
      pageStateOf(this.memory.now, this.#told),
    );
    void this.panels.refresh();
  }

  #makePanels(): Panels {
    return new Panels({
      start: (tabId, origin) => this.session.start(tabId, origin),
      talk: (about) => this.talk.start(about),
      stopTalking: (how) => void this.talk.stop(how),
      latch: () => void this.talk.latch(),
      take: (message, beside) => this.#fromPanel(message, beside),
      use: (tabId) => this.session.use(tabId),
      changed: (count) => {
        this.#panelCount = count;
        void this.memory.ready.then(() => this.show());
      },
      opened: () => this.hub.greet(),
      pageIn: (windowId) => pageIn(windowId, () => this.memory.now),
      present: () => [{ type: "status", status: this.hub.status }, ...presentFor(this.memory.now)],
    });
  }

  #fromPanel(message: OtherFromPanel, beside: number | undefined): void {
    if (message.type === "send") this.#send(message.message, beside);
    else if (message.type === "stop") void this.session.stop();
    else if (message.type === "point") {
      if (this.memory.now.session) this.memory.change({ pointing: message.on });
    } else if (message.type === "typing") this.#after.typing(message.on, beside);
    else if (message.type === "remove-mark") this.#marks.remove(message.number);
    else if (message.type === "hush") this.voice.hush();
    else if (message.type === "clear-marks") void this.#after.clear();
    else this.hub.again();
  }

  /** A panel sends decisions and typed remarks. Everything else is the worker's own to say. */
  #send(message: FromSurface, beside: number | undefined): void {
    if (message.type === "decision") this.#decide(message);
    else if (message.type === "remark") this.#after.typed(message, beside);
  }

  /** Noted first, because a line that has just broken says nothing about it. */
  #decide(decision: Decision): void {
    this.#decisions.made(decision);
    this.hub.send(decision);
  }

  /** A sentence may still be on its way when the person holds the key to talk or stops the session. */
  #say(message: SayMessage): void {
    const { session, capture } = this.memory.now;
    if (session && (capture?.mode !== "voice" || capture.handsFree)) void this.voice.say(message);
  }

  #hear(message: FromHub): void {
    if (message.type === "need") void this.#needs.answer(message);
    else if (message.type === "say") this.#say(message);
    else if (message.type === "hush") this.voice.hush();
    else if (message.type === "order") void this.orders.take(message);
    else if (message.type === "cut") void this.talk.cut(message.remarkId);
    else this.#share(message);
  }

  /** What the panels show too. */
  #share(message: Exclude<FromHub, { type: "need" | "say" | "hush" | "cut" | "order" }>): void {
    if (message.type === "state") {
      this.#told = message;
      void this.session.heard(message);
      this.show();
    }
    if (message.type === "draft") this.#after.drafted(message.draft);
    this.panels.say(message);
    this.#decisions.heard(message);
  }
}
