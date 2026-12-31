/** The panel's memory: signals fed by the hub and the browser. Views read it, `actions.ts` acts on it. */
import type { AskMessage, Draft, FromHub } from "@exploroo/protocol";
import { batch, computed, signal } from "@preact/signals";
import { type LateChanges, noteChange } from "./late-change.js";
import type { AnswerTo, Capture, HubLink, LinkStatus, PageInfo, PageReach, PanelHost } from "./link.js";
import { EMPTY, type Model, receive } from "./model.js";
import { heard, lookAt, type Viewed } from "./picture.js";
import { newsOf, openDrafts } from "./reading.js";
import { WORDS } from "./words.js";

/** Marks the voice download as asked for. It has no id of its own. */
export const VOICE_INSTALL = "install-voice";
/** The same for looking at connectors. */
export const TRACKERS = "trackers";
/** And for the test issue. */
export const TEST_ISSUE = "test-issue";

export type Screen = "session" | "settings";

function createSignals() {
  const model = signal<Model>(EMPTY);
  const selectedId = signal<string | undefined>(undefined);
  const drafts = computed(() => openDrafts(model.value));
  const reach = signal<PageReach>("inside");
  const isOn = computed(() => (model.value.state?.state ?? "off") !== "off");
  return {
    model,
    drafts,
    status: signal<LinkStatus>("connecting"),
    page: signal<PageInfo | undefined>(undefined),
    reach,
    /** A session is on and the tab in front is not in it, so nothing is captured there. */
    isOutside: computed(() => isOn.value && reach.value !== "inside"),
    /** The last page seen, so a correction can be typed from another tab. */
    lastPage: signal<PageInfo | undefined>(undefined),
    pointing: signal(false),
    capture: signal<Capture | undefined>(undefined),
    level: signal(0),
    /** The sentence Exploroo says aloud right now. */
    saying: signal<string | undefined>(undefined),
    screen: signal<Screen>("session"),
    selectedId,
    selected: computed<Draft | undefined>(() => drafts.value.find(({ id }) => id === selectedId.value)),
    editingId: signal<string | undefined>(undefined),
    /** The logged issue that is open to be read, and the one whose text is being changed. */
    openedId: signal<string | undefined>(undefined),
    changingId: signal<string | undefined>(undefined),
    /** The logged issue whose upload was pressed last. Until the hub answers, that is what it is busy with. */
    uploadingId: signal<string | undefined>(undefined),
    /** Ids picked with the checkboxes. Undefined when not choosing. */
    chosen: signal<ReadonlySet<string> | undefined>(undefined),
    /** Drafts and asks with a decision on its way to the hub. */
    busy: signal<ReadonlySet<string>>(new Set()),
    /** What the hub said nothing about in time. */
    unanswered: signal<ReadonlySet<string>>(new Set()),
    /** Fingerprints whose exact text was on screen. */
    seenPrints: signal<ReadonlySet<string>>(new Set()),
    changedFrom: signal<ReadonlyMap<string, Draft>>(new Map()),
    held: signal<ReadonlySet<string>>(new Set()),
    viewed: signal<Viewed | undefined>(undefined),
    typed: signal(""),
    /** Set when the person said the typed remark is a new one, not about the selected draft. */
    isNewRemark: signal(false),
    /** The draft the person chose to correct with the next typed remark. One that opened by itself is not chosen. */
    correctingId: signal<string | undefined>(undefined),
    news: signal(""),
    /** A problem that belongs to the last thing the person did in this panel. */
    notice: signal(""),
    isStarting: signal(false),
    /** Asked to listen, and not yet told that the microphone closed again. */
    isLatched: signal(false),
  };
}

type Signals = ReturnType<typeof createSignals>;

export interface Store extends Signals, LateChanges {
  link: HubLink;
  host: PanelHost;
  /** Where the caret was in the typed remark, so a new mark lands there. */
  caret: { at: number };
  /** The latest decision on each id, so that only its own wait can end. */
  waits: Map<string, object>;
  dispose(): void;
}

export function without(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return new Set([...ids].filter((existing) => existing !== id));
}

/** The person has just asked for it, from the settings. */
function openTest(signals: Signals, before: Model, { id }: Draft): void {
  if (!signals.busy.value.has(TEST_ISSUE) || before.drafts.some((known) => known.id === id)) return;
  signals.busy.value = without(signals.busy.value, TEST_ISSUE);
  signals.chosen.value = undefined;
  signals.editingId.value = undefined;
  signals.selectedId.value = id;
  signals.screen.value = "session";
}

/** The first draft to wait opens by itself, and so does one that failed. Nothing takes the place of what the person reads. */
function openFirstDraft(signals: Signals, before: Model, message: FromHub): void {
  if (message.type === "draft" && message.draft.isTest) openTest(signals, before, message.draft);
  if (message.type !== "draft" || signals.selected.value || signals.chosen.value) return;
  const { id, status } = message.draft;
  const isFirst = status === "waiting" && openDrafts(before).length === 0;
  if (isFirst || status === "failed" || status === "unknown") signals.selectedId.value = id;
}

function forgetSession(signals: Signals): void {
  lookAt(signals.viewed, undefined);
  signals.typed.value = "";
  signals.notice.value = "";
  signals.isNewRemark.value = false;
  signals.correctingId.value = undefined;
  signals.openedId.value = undefined;
  signals.changingId.value = undefined;
  signals.capture.value = undefined;
}

function settle({ busy, unanswered }: Pick<Signals, "busy" | "unanswered">, message: FromHub): void {
  // The hub answers a decision without an id, such as the voice download, with a new state.
  if (message.type === "state") busy.value = without(busy.value, VOICE_INSTALL);
  if (message.type === "trackers") {
    busy.value = without(busy.value, TRACKERS);
    unanswered.value = without(unanswered.value, TRACKERS);
  }
  if (message.type === "draft") busy.value = without(busy.value, message.draft.id);
  if (message.type === "picture" && message.isLast) busy.value = without(busy.value, message.pictureId);
  if (message.type === "ask") busy.value = without(busy.value, message.id);
  if (message.type === "reply") {
    const settled = without(busy.value, message.id);
    busy.value = message.undo ? without(settled, message.undo.changeId) : settled;
  }
}

function onMessage(signals: Signals & LateChanges, message: FromHub): void {
  batch(() => {
    const before = signals.model.value;
    const after = receive(before, message);
    signals.model.value = after;
    settle(signals, message);
    heard(signals.viewed, before.drafts, message);
    noteChange(signals, before.drafts, message);
    openFirstDraft(signals, before, message);
    const hasStopped =
      before.state !== undefined && before.state.state !== "off" && after.state?.state === "off";
    if (hasStopped) forgetSession(signals);
    const news = newsOf(before, after, message);
    if (news) signals.news.value = news;
  });
}

const TAGS = /\[\d{1,2}\] ?/g;
const withoutTags = (text: string) => text.replace(TAGS, "").trimStart();

/** Marks alone are not a typed remark yet: the person may still pick up the talk button. */
export const hasTypedWords = (store: Store) => withoutTags(store.typed.value).trim() !== "";

const tagFor = (number: number) => `[${number}]`;

/** A mark made while typing appears in the text where the caret was, so the words and the thing stay together. */
function onCapture(store: Store, capture: Capture | undefined): void {
  const before = store.capture.peek();
  store.capture.value = capture;
  if (capture?.mode !== "voice") store.isLatched.value = false;
  // What was marked before talking goes with the spoken remark, so its tags leave the typed text.
  if (capture?.mode === "voice" && before?.mode !== "voice")
    store.typed.value = withoutTags(store.typed.peek());
  if (capture?.mode !== "text") return;
  const known = before?.mode === "text" ? before.marks : [];
  for (const { number } of capture.marks) {
    if (known.some((mark) => mark.number === number)) continue;
    const text = store.typed.peek();
    const at = Math.min(store.caret.at, text.length);
    const lead = at === 0 || text[at - 1] === " " ? "" : " ";
    const added = `${lead}${tagFor(number)} `;
    store.typed.value = text.slice(0, at) + added + text.slice(at).trimStart();
    store.caret.at = at + added.length;
  }
}

export function createStore(link: HubLink, host: PanelHost): Store {
  const signals = createSignals();
  const store: Store = {
    ...signals,
    link,
    host,
    caret: { at: 0 },
    waits: new Map(),
    ownFills: new Set<string>(),
    ownEdits: new Map(),
    holds: new Map(),
    arrivals: new Map(),
    dispose: () => {},
  };
  const stops = [
    link.onMessage((message) => onMessage(store, message)),
    link.onStatus((status) => {
      signals.status.value = status;
      if (status === "lost") signals.busy.value = new Set();
    }),
    host.onReach((reach) => {
      signals.reach.value = reach;
    }),
    host.onPage((page) => {
      signals.page.value = page;
      if (page && !signals.isOutside.value) signals.lastPage.value = page;
    }),
    host.onPointing((on) => {
      signals.pointing.value = on;
    }),
    host.onCapture((capture) => onCapture(store, capture)),
    host.onLevel((level) => {
      signals.level.value = level;
    }),
    host.onSaying((text) => {
      signals.saying.value = text;
    }),
    signals.isOutside.subscribe((isOutside) => {
      if (isOutside) signals.news.value = WORDS.outside.news;
    }),
  ];
  store.dispose = () => {
    lookAt(signals.viewed, undefined);
    for (const stop of stops) stop();
  };
  return store;
}

/** The open question, one at a time. */
export const openQuestion = (store: Store): AskMessage | undefined =>
  store.model.value.asks.find(({ kind }) => kind === "question");

/** What a typed remark is about: the draft the person chose to correct, or else the open question. Otherwise it is new. */
export function aboutOf(store: Store): AnswerTo | undefined {
  if (store.isNewRemark.value) return undefined;
  const draft = store.selected.value;
  if (draft && draft.id === store.correctingId.value) return { kind: "draft", id: draft.id };
  const question = openQuestion(store);
  return question && { kind: "ask", id: question.id };
}

export const canAct = (store: Store) => store.status.value === "connected";
/** Talking and pointing need a page of the session. */
export const canCapture = (store: Store) => canAct(store) && !store.isOutside.value;
export const isListening = (store: Store) => store.capture.value?.mode === "voice";
/** Listening that stays on, beside the drafts. Known at once for a press in this panel, or the view would jump until the worker has said it too. */
export const isHandsFree = (store: Store) =>
  isListening(store) && (store.isLatched.value || store.capture.value?.handsFree === true);
