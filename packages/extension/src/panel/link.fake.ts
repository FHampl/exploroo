/** A link and a host in memory, for tests and the gallery. It records what the panel does and says what it is told to. */
import type { FromHub, FromSurface } from "@exploroo/protocol";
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

/** Holds a value and tells it to each new listener at once, as the real host does. */
function teller<T>(first: T) {
  let present = first;
  const listeners = new Set<(value: T) => void>();
  return {
    get: () => present,
    tell(value: T) {
      present = value;
      for (const listener of listeners) listener(value);
    },
    on(listener: (value: T) => void) {
      listeners.add(listener);
      listener(present);
      return () => void listeners.delete(listener);
    },
  };
}

/** The tab in front. Its reach is told first, as the real host does. */
function tabTeller() {
  const reach = teller<PageReach>("inside");
  const page = teller<PageInfo | undefined>(undefined);
  return {
    onReach: reach.on,
    onPage: page.on,
    tell(value: PageInfo | undefined, reached: PageReach = value ? "inside" : "nothing") {
      reach.tell(reached);
      page.tell(value);
    },
  };
}

export interface FakeAnswers {
  start: StartResult;
  talk: TalkResult;
  /** Left out, the person allows it. */
  allow?: boolean;
}

export interface FakePanel {
  link: HubLink;
  host: PanelHost;
  sent: FromSurface[];
  calls: string[];
  say(...messages: FromHub[]): void;
  status(value: LinkStatus): void;
  /** Left out, the reach is "inside" for a page and "nothing" without one. */
  page(value: PageInfo | undefined, reach?: PageReach): void;
  capture(value: Capture | undefined): void;
  level(value: number): void;
  saying(value: string | undefined): void;
}

type Note = (name: string) => (detail?: unknown) => void;

/** What the browser asks the person first. */
const fakeAsking = (answers: FakeAnswers, note: Note) => ({
  async startSession() {
    note("start")();
    return answers.start;
  },
  async allowSite(origin: string) {
    note("allow")(origin);
    return answers.allow ?? true;
  },
});

function fakeTalking(
  answers: FakeAnswers,
  note: Note,
  capture: ReturnType<typeof teller<Capture | undefined>>,
) {
  return {
    async startTalking(about?: AnswerTo) {
      note("talk")(about);
      if (answers.talk === "listening") {
        capture.tell({ mode: "voice", remarkId: "live", startedAt: Date.now(), marks: [], hearing: false });
      }
      return answers.talk;
    },
    stopTalking(how: "send" | "throw-away") {
      note("stop-talking")(how);
      capture.tell(undefined);
    },
    keepListening() {
      note("keep-listening")();
      const present = capture.get();
      if (present) capture.tell({ ...present, handsFree: true });
    },
  };
}

export function createFakePanel(answers: FakeAnswers = { start: "started", talk: "listening" }): FakePanel {
  const sent: FromSurface[] = [];
  const calls: string[] = [];
  const status = teller<LinkStatus>("connecting");
  const tab = tabTeller();
  const pointing = teller(false);
  const level = teller(0);
  const saying = teller<string | undefined>(undefined);
  const capture = teller<Capture | undefined>(undefined);
  const hearers = new Set<(message: FromHub) => void>();
  const note =
    (name: string) =>
    (detail: unknown = "") =>
      void calls.push(`${name} ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.trim());

  const link: HubLink = {
    send: (message) => void sent.push(message),
    onMessage(listener) {
      hearers.add(listener);
      return () => void hearers.delete(listener);
    },
    onStatus: status.on,
  };

  const host: PanelHost = {
    ...fakeAsking(answers, note),
    stopSession: () => note("stop")(),
    setPointing(on) {
      note("point")(String(on));
      pointing.tell(on);
    },
    ...fakeTalking(answers, note, capture),
    removeMark(number) {
      note("remove-mark")(String(number));
      const present = capture.get();
      if (present)
        capture.tell({ ...present, marks: present.marks.filter((mark) => mark.number !== number) });
    },
    clearMarks() {
      note("clear-marks")();
      capture.tell(undefined);
    },
    onLevel: level.on,
    onSaying: saying.on,
    hush() {
      note("hush")();
      saying.tell(undefined);
    },
    openLink: note("open"),
    openShortcuts: () => note("shortcuts")(),
    reconnect: () => note("reconnect")(),
    onReach: tab.onReach,
    onPage: tab.onPage,
    onPointing: pointing.on,
    onCapture: capture.on,
  };

  return {
    link,
    host,
    sent,
    calls,
    say(...messages: FromHub[]) {
      for (const message of messages) for (const hear of hearers) hear(message);
    },
    status: status.tell,
    page: tab.tell,
    capture: capture.tell,
    level: level.tell,
    saying: saying.tell,
  };
}
