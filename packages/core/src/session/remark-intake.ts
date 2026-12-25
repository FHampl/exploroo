/** Takes remarks as they are made: words, sound, marks. Capture never waits for the AI (SPD-2.a). */
import type { RemarkMessage } from "@exploroo/protocol";
import { RemarkRecorder } from "../context/remark-recorder.js";
import type { Heard } from "../ports.js";
import { inTurn } from "./guard.js";
import type { IntakeParts } from "./intake-parts.js";
import {
  hasNoWords,
  hear,
  isEcho,
  isImagined,
  isQuiet,
  isTalking,
  type Live,
  lastWords,
  lostOf,
  orderOf,
  type Phase,
  remember,
} from "./live-remark.js";
import { safeMark, safePlace, safeSaid, safeTarget, safeWords } from "./mask-intake.js";
import { Pauses } from "./pauses.js";
import { Echo } from "./remark-echo.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

/** A remark that stops arriving is ended with what came, so the state never hangs on "listening". */
const SILENT_MS = 20_000;
/** After this long the panel says that the words are still being written down. */
const WRITING_SHOWN_AFTER_MS = 1500;
const MOST_REMEMBERED = 500;

export class RemarkIntake {
  readonly #shared: Shared;
  readonly #parts: IntakeParts;
  readonly #live = new Map<string, Live>();
  /** Ids that were begun before, so a message sent twice starts nothing twice. */
  readonly #seen = new Set<string>();
  /** Remarks become remarks in the order they ended, however long the last words of one take. */
  readonly #inOrder = inTurn();
  #closing = 0;
  readonly #echo: Echo;
  readonly #pauses: Pauses;

  constructor(shared: Shared, parts: IntakeParts) {
    this.#shared = shared;
    this.#parts = parts;
    this.#echo = new Echo(shared);
    this.#pauses = new Pauses(shared);
  }

  get isListening(): boolean {
    return [...this.#live.values()].some((live) => live.stream !== undefined && !live.hasEnded);
  }

  /** The page has changed. */
  moved(): void {
    for (const live of this.#live.values()) if (!live.hasEnded) this.#pauses.moved(live);
  }

  take(message: RemarkMessage): void {
    const live = this.#live.get(message.id);
    if (message.phase === "begin") this.#begin(message);
    else if (live && !live.hasEnded) this.#more(live, message);
  }

  #more(live: Live, message: Exclude<RemarkMessage, { phase: "begin" }>): void {
    const own = this.#shared.settings().privacy.mask;
    this.#wait(live);
    if (message.phase === "audio") hear(this.#shared, live, message);
    else if (message.phase === "end") void this.#end(live, message);
    else if (message.phase === "cancel") this.#cancel(live);
    else if (message.phase === "listen") this.#pauses.listen(live, message);
    else if (message.phase === "mark") live.recorder.take({ ...message, mark: safeMark(message.mark, own) });
    else live.recorder.take({ ...message, target: safeTarget(message.target, own) });
    this.#noteTalking();
  }

  /** Exploroo says nothing while the person talks (TLK-7.c). */
  #noteTalking(): void {
    this.#parts.voice.personTalks([...this.#live.values()].some(isTalking));
  }

  /** The session stops. A remark without an end is not a remark yet. One that has ended is kept with what was heard. */
  cancelAll(): void {
    for (const live of [...this.#live.values()]) {
      if (!live.end) this.#cancel(live);
      else this.#close(live, live.end, this.#giveUp(live));
    }
  }

  /** Says whether the remark is whole without the speech engine's last words. */
  #giveUp({ stream }: Live): boolean {
    if (stream) this.#shared.guard.attempt("speech.cancel", () => stream.cancel());
    return stream === undefined;
  }

  /** A remark that comes a second time starts nothing twice. The surface sends again what it did not hear the end of. */
  #begin(message: Phase<"begin">): void {
    if (this.#live.has(message.id)) return;
    const known = this.#parts.known(message.id);
    if (known || this.#seen.has(message.id)) {
      this.#echo.again(message.id, known);
      return;
    }
    const refusal = this.#parts.refusal(message);
    if (refusal) {
      this.#shared.talk.exploroo({ id: this.#shared.ports.clock.id("reply"), text: refusal });
      this.#echo.none(message.id);
      return;
    }
    const begin = { ...message, place: safePlace(message.place, this.#shared.settings().privacy.mask) };
    const live: Live = {
      begin,
      root: this.#parts.rootOf(begin),
      recorder: new RemarkRecorder(begin),
      sequence: -1,
      hasEnded: false,
      stopWaiting: () => undefined,
    };
    if (begin.mode === "voice" && !this.#listen(live)) {
      this.#echo.none(begin.id);
      return;
    }
    remember(this.#seen, begin.id, MOST_REMEMBERED);
    this.#live.set(begin.id, live);
    this.#noteTalking();
    this.#wait(live);
    this.#shared.touch();
  }

  /** Starting to talk stops a reply (TLK-2.c). A remark that only follows another in an open microphone does not (TLK-7.c). */
  #listen(live: Live): boolean {
    const { guard, ports, talk } = this.#shared;
    if (![...this.#live.values()].some(({ listening }) => listening)) this.#parts.voice.hush();
    const stream = guard.attempt("speech.listen", () =>
      ports.speech.listen((heard) => this.#words(live, heard)),
    );
    if (!stream) {
      talk.exploroo({ id: ports.clock.id("reply"), remarkId: live.root, text: SAYS.remark.noVoice });
      return false;
    }
    live.stream = stream;
    return true;
  }

  #wait(live: Live): void {
    live.stopWaiting();
    live.stopWaiting = this.#shared.ports.timers.after(SILENT_MS, () => {
      const at = this.#shared.ports.clock.now();
      void this.#end(live, { type: "remark", id: live.begin.id, phase: "end", at });
    });
  }

  /** Words while the person still speaks (TLK-3.b). */
  #words(live: Live, heard: Heard): void {
    if (this.#live.get(live.begin.id) !== live || isImagined(live)) return;
    live.recorder.heard(heard);
    if (live.hasEnded || heard.text.trim() === "") return;
    live.hasWords = true;
    this.#noteTalking();
    // Said to an open question, so it is the answer (ISS-4.a).
    if (this.#pauses.heard(live, heard.text)) live.root = this.#parts.asked() ?? live.root;
    this.#echo.soFar(live, safeSaid(heard.text, this.#shared.settings().privacy.mask));
  }

  async #end(live: Live, end: Phase<"end">): Promise<void> {
    if (live.hasEnded) return;
    live.hasEnded = true;
    live.end = end;
    this.#pauses.stop(live);
    live.stopWaiting();
    live.recorder.take(end);
    this.#noteTalking();
    this.#shared.touch();
    this.#showWaiting(live);
    const last = lastWords(this.#shared, live);
    this.#closing += 1;
    await this.#inOrder(async () => {
      const isWhole = await last;
      this.#closing -= 1;
      if (this.#live.get(live.begin.id) === live) this.#close(live, end, isWhole);
    });
  }

  /** A spoken remark says after a moment that it is still written down. A typed one that waits behind it shows its words. */
  #showWaiting(live: Live): void {
    if (live.stream) {
      const show = () => this.#echo.writing(live);
      live.stopWaiting = this.#shared.ports.timers.after(WRITING_SHOWN_AFTER_MS, show);
      return;
    }
    const typed = live.recorder.finish();
    if (this.#closing === 0 || hasNoWords(typed)) return;
    this.#echo.soFar(live, safeSaid(typed.words.text, this.#shared.settings().privacy.mask));
  }

  /** The remark is over. Without the last words it is kept with what there is, and the person is told (SPD-3.c). */
  #close(live: Live, end: Phase<"end">, isWhole: boolean): void {
    live.stopWaiting();
    this.#live.delete(live.begin.id);
    const heard = live.recorder.finish();
    const isEmpty = hasNoWords(heard);
    const nothing = isQuiet(live, heard) || isEcho(live, heard, this.#parts.voice);
    if (nothing || (isEmpty && isWhole)) {
      this.#takeBack(live);
      if (!nothing) this.#echo.nothingSaid(live);
      this.#shared.touch();
      return;
    }
    const order = isWhole ? orderOf(heard) : undefined;
    if (order) {
      this.#echo.ordered(live, heard.words.text);
      this.#parts.ordered(order, live.begin.id);
      this.#shared.touch();
      return;
    }
    // SEC-5.c: masked here, before the AI, the journal and the draft get the words.
    const remark = { ...heard, words: safeWords(heard.words, this.#shared.settings().privacy.mask) };
    const lost = isWhole ? undefined : lostOf(isEmpty);
    const { joined, written } = this.#parts.finished(remark, live.root, end.at, lost);
    this.#echo.kept(live, joined, remark.words.text, written);
    if (isWhole) this.#echo.written(live);
    else this.#echo.lost(live, joined, isEmpty);
  }

  #cancel(live: Live): void {
    live.hasEnded = true;
    live.stopWaiting();
    this.#pauses.stop(live);
    this.#live.delete(live.begin.id);
    this.#noteTalking();
    const { stream } = live;
    if (stream) this.#shared.guard.attempt("speech.cancel", () => stream.cancel());
    this.#takeBack(live);
    this.#shared.touch();
  }

  /** Words shown while speaking leave the panel: nothing of the remark is kept. */
  #takeBack(live: Live): void {
    this.#echo.none(live.begin.id);
    this.#echo.written(live);
  }
}
