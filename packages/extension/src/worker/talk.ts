/** A spoken remark from the press to the end, whoever pressed: the panel, the key in the page or the shortcut. */
import type { Target } from "@exploroo/protocol";
import type { AnswerTo, TalkResult } from "../panel/link.js";
import { sinceStart } from "../wire/rules.js";
import { endBehind, followingOn, micOf } from "./listening.js";
import type { Desk, MarkKeeper } from "./marks.js";
import type { KeptCapture, KeptSession } from "./memory.js";
import type { Microphone, Opened } from "./microphone.js";
import type { Voice } from "./voice.js";

export interface TalkParts extends Desk {
  marks: MarkKeeper;
  microphone: Microphone;
  voice: Voice;
  /** Opens the tab that asks for the microphone, and ends when the person has answered there. */
  askForMicrophone(): Promise<boolean>;
  /** How loud it is now, for the panels. */
  level(level: number): void;
}

/** Shorter than this a press is a tap: listening stays on until the next one. As in the panel. */
const TAP_MS = 350;
const MOST_EARLY = 20;
export const placeOf = (session: KeptSession) => {
  const tab = session.tabs.find(({ id }) => id === session.currentTab);
  return tab?.place && tab.view ? { place: tab.place, view: tab.view } : session.last;
};

export class Talk {
  readonly #parts: TalkParts;
  /** The remark that is just being finished. The next one waits for it. */
  #ending: Promise<void> = Promise.resolve();
  #pressedAt = 0;
  /** What the pointer rested on while the microphone was still opening. The remark has not begun for the hub then. */
  #early: { key: string; at: number; target: Target }[] = [];

  constructor(parts: TalkParts) {
    this.#parts = parts;
  }

  /** Asked anew each time: it changes while something is awaited. */
  #voice(): KeptCapture | undefined {
    const { capture } = this.#parts.memory.now;
    return capture?.mode === "voice" && capture.phase !== "ending" ? capture : undefined;
  }

  async start(about?: AnswerTo): Promise<TalkResult> {
    const startedAt = Date.now();
    // Whoever starts to talk is not talked over, whatever the hub has noticed so far.
    this.#parts.voice.hush();
    await this.#ending;
    if (this.#voice()) return "listening";
    if (!this.#parts.memory.now.session) return "microphone-refused";
    const before = this.#parts.memory.now.capture;
    const key = this.#begin(startedAt, about);
    const opened = await this.#parts.microphone.open(key, startedAt);
    if (this.#voice()?.key !== key) {
      // Released before the microphone was there, so nothing was said.
      if (opened === "opened") await this.#parts.microphone.close(key);
      return "listening";
    }
    if (opened === "opened") this.#listen(key);
    else return this.#refused(key, before, opened);
    return "listening";
  }

  async stop(how: "send" | "throw-away"): Promise<void> {
    const capture = this.#voice();
    if (!capture) return;
    if (how === "send" && capture.phase === "open") {
      this.#ending = this.#end(capture.key, Date.now());
      return this.#ending;
    }
    const { hub, marks, microphone } = this.#parts;
    if (capture.phase === "open") hub.send({ type: "remark", id: capture.key, phase: "cancel" });
    if (how === "throw-away") marks.drop();
    else this.#backToText(capture.key, capture);
    this.#ending = microphone.close(micOf(capture));
    await this.#ending;
  }

  /** A tap: listening stays on. */
  async latch(): Promise<void> {
    await this.#ending;
    const capture = this.#voice();
    if (!capture || capture.handsFree) return;
    this.#parts.memory.changeCapture(capture.key, { handsFree: true });
    if (capture.phase === "open") this.#parts.hub.send({ type: "remark", id: capture.key, phase: "listen" });
  }

  /** The hub heard a pause. This remark ends, and the next begins without the microphone closing. */
  async cut(remarkId: string): Promise<void> {
    if (this.#voice()?.key !== remarkId) return;
    await this.#parts.marks.settled();
    const before = this.#voice();
    if (before?.key !== remarkId || before.phase !== "open" || !before.handsFree) return;
    const { memory, marks } = this.#parts;
    const startedAt = Date.now();
    const next = followingOn(before, startedAt);
    memory.change({ capture: next });
    this.#listen(next.key);
    // Numbers start again with the new remark, so the marks of this one leave the page first.
    memory.change({ settled: { remarkId, spots: before.spots } });
    void marks.retire();
    this.#ending = endBehind(this.#parts, before, startedAt);
    await this.#ending;
  }

  /** The key in the page. Held it talks until the release, tapped it listens until the next press. */
  press(at: number): void {
    if (this.#voice()) return void this.stop("send");
    this.#pressedAt = at;
    void this.start();
  }

  release(at: number): void {
    const capture = this.#voice();
    // The worker may have been stopped since the press. The remark still knows when it began.
    const isHeld = capture && at - (this.#pressedAt || capture.startedAt) >= TAP_MS;
    if (capture && !capture.handsFree) void (isHeld ? this.stop("send") : this.latch());
    this.#pressedAt = 0;
  }

  toggle(): void {
    if (this.#voice()) return void this.stop("send");
    void this.start();
    void this.latch();
  }

  /** `mic` names the microphone's recording. Its sound goes to whichever remark is open in it. */
  audio(mic: string, sequence: number, samples: string): void {
    const capture = this.#recorded(mic);
    if (capture) this.#parts.hub.send({ type: "remark", id: capture.key, phase: "audio", sequence, samples });
  }

  heard(mic: string): void {
    const capture = this.#recorded(mic);
    if (capture) this.#parts.memory.changeCapture(capture.key, { hearing: true });
  }

  level(mic: string, level: number): void {
    if (this.#recorded(mic)) this.#parts.level(level);
  }

  #recorded(mic: string): KeptCapture | undefined {
    const { capture } = this.#parts.memory.now;
    return capture && micOf(capture) === mic ? capture : undefined;
  }

  rest(at: number, target: Target): void {
    const capture = this.#voice();
    if (!capture) return;
    if (capture.phase !== "open") {
      this.#early = [...this.#early, { key: capture.key, at, target }].slice(-MOST_EARLY);
      return;
    }
    const since = sinceStart(at, capture.startedAt);
    this.#parts.hub.send({ type: "remark", id: capture.key, phase: "rest", at: since, target });
  }

  /** After the browser stopped the worker. The hidden document kept recording, so an open remark simply goes on. */
  async resume(): Promise<void> {
    const { capture } = this.#parts.memory.now;
    if (capture?.mode !== "voice") return;
    if (capture.phase === "opening") return this.stop("send");
    this.#introduce(capture);
    if (capture.phase === "open" && (await this.#parts.microphone.isRecording())) return;
    this.#ending = this.#end(capture.key, Date.now());
    await this.#ending;
  }

  /** Marks made before the press belong to the first word. */
  #begin(startedAt: number, about: AnswerTo | undefined): string {
    const { memory, album, marks } = this.#parts;
    const { capture } = memory.now;
    const key = crypto.randomUUID();
    if (capture) album.rename(capture.key, key);
    else void marks.retire();
    memory.change({
      capture: {
        mode: "voice",
        phase: "opening",
        key,
        startedAt,
        marks: (capture?.marks ?? []).map((mark) => ({ ...mark, at: 0 })),
        spots: capture?.spots ?? [],
        hearing: false,
        about,
      },
    });
    return key;
  }

  #listen(key: string): void {
    this.#parts.memory.changeCapture(key, { phase: "open" });
    const { capture } = this.#parts.memory.now;
    if (!capture) return;
    this.#introduce(capture);
    for (const { key: of, at, target } of this.#early.splice(0)) if (of === key) this.rest(at, target);
    // Taken ahead: without a change it is the remark's picture. While listening the words may come much later.
    const { camera, memory } = this.#parts;
    if (!capture.handsFree && memory.now.session)
      void camera.shoot(memory.now.session.currentTab, "if-changed");
  }

  #introduce({ key, startedAt, marks, about }: KeptCapture): void {
    const { hub, memory } = this.#parts;
    const { session, capture } = memory.now;
    if (!session) return;
    const begin = { type: "remark", id: key, phase: "begin", mode: "voice", at: startedAt } as const;
    hub.send({ ...begin, ...placeOf(session), ...(about && { about }) });
    if (capture?.handsFree) hub.send({ type: "remark", id: key, phase: "listen" });
    for (const mark of marks) hub.send({ type: "remark", id: key, phase: "mark", mark });
  }

  async #end(key: string, at: number): Promise<void> {
    const { memory, hub, album, camera, marks, microphone, catchUp } = this.#parts;
    memory.changeCapture(key, { phase: "ending" });
    const { session, capture: open } = memory.now;
    const tabId = open?.spots.at(-1)?.tabId ?? session?.currentTab;
    if (tabId !== undefined) album.add(key, camera.shoot(tabId, open?.handsFree ? "now" : "if-changed"));
    camera.next();
    const mic = open ? micOf(open) : key;
    await Promise.all([microphone.close(mic), marks.settled(), catchUp()]);
    const { capture } = memory.now;
    if (capture?.key !== key) return;
    hub.send({ type: "remark", id: key, phase: "end", at });
    memory.change({ capture: undefined, settled: { remarkId: key, spots: capture.spots } });
  }

  async #refused(
    key: string,
    before: KeptCapture | undefined,
    opened: Exclude<Opened, "opened">,
  ): Promise<TalkResult> {
    const { memory, askForMicrophone } = this.#parts;
    if (memory.now.capture) this.#backToText(before?.key ?? key, memory.now.capture);
    const isAllowed = await askForMicrophone();
    // Allowed only now. Nobody holds the key any more, so nothing starts by itself.
    return opened === "ask" && isAllowed ? "listening" : "microphone-refused";
  }

  /** Nothing was said. The marks stay for a typed remark or the next try. */
  #backToText(key: string, { key: voiceKey, marks, spots, startedAt }: KeptCapture): void {
    const { memory, album } = this.#parts;
    album.rename(voiceKey, key);
    const text: KeptCapture = { mode: "text", key, startedAt, marks, spots, hearing: false };
    memory.change({ capture: marks.length > 0 ? text : undefined });
  }
}
