/** Takes remarks as they are made: words, sound, marks. Capture never waits for the AI (SPD-2.a). */
import type { RemarkMessage } from "@exploroo/protocol";
import { type Remark, RemarkRecorder } from "../context/remark-recorder.js";
import type { Heard } from "../ports.js";
import { inTurn } from "./guard.js";
import { echoId, hasNoWords, type Live, noticeId, type Phase, samplesOf } from "./live-remark.js";
import { safeMark, safePlace, safeSaid, safeTarget, safeWords } from "./mask-intake.js";
import type { Shared } from "./shared.js";
import type { Voice } from "./speak.js";
import { SAYS } from "./words.js";

/** A remark that stops arriving is ended with what came, so the state never hangs on "listening". */
const SILENT_MS = 20_000;
/** On a busy machine the last words can take many seconds. Nothing a person said is given up sooner. */
const LAST_WORDS_WITHIN_MS = 60_000;
/** After this long the panel says that the words are still being written down. */
const WRITING_SHOWN_AFTER_MS = 1500;
const MOST_REMEMBERED = 500;

export interface IntakeParts {
  voice: Voice;
  /** Why a remark may not begin here and now, in words for the person. */
  refusal(begin: Phase<"begin">): string | undefined;
  rootOf(begin: Phase<"begin">): string;
  /**
   * `endedAt` is the surface's time, like the times of steps and errors. `lost` says what the speech engine
   * did not write down. Gives the remark the words joined.
   */
  finished(remark: Remark, root: string, endedAt: number, lost?: "all" | "end"): string;
}

export class RemarkIntake {
  readonly #shared: Shared;
  readonly #parts: IntakeParts;
  readonly #live = new Map<string, Live>();
  /** Ids that were begun before, so a message sent twice starts nothing twice. */
  readonly #seen = new Set<string>();
  /** Remarks become remarks in the order they ended, however long the last words of one take. */
  readonly #inOrder = inTurn();
  #closing = 0;

  constructor(shared: Shared, parts: IntakeParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  get isListening(): boolean {
    return [...this.#live.values()].some((live) => live.stream !== undefined && !live.hasEnded);
  }

  take(message: RemarkMessage): void {
    const live = this.#live.get(message.id);
    if (message.phase === "begin") this.#begin(message);
    else if (live && !live.hasEnded) this.#more(live, message);
  }

  #more(live: Live, message: Exclude<RemarkMessage, { phase: "begin" }>): void {
    const own = this.#shared.settings().privacy.mask;
    this.#wait(live);
    if (message.phase === "audio") this.#hear(live, message);
    else if (message.phase === "end") void this.#end(live, message);
    else if (message.phase === "cancel") this.#cancel(live);
    else if (message.phase === "mark") live.recorder.take({ ...message, mark: safeMark(message.mark, own) });
    else live.recorder.take({ ...message, target: safeTarget(message.target, own) });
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

  #begin(message: Phase<"begin">): void {
    if (this.#seen.has(message.id)) return;
    const refusal = this.#parts.refusal(message);
    if (refusal) {
      this.#shared.talk.exploroo({ id: this.#shared.ports.clock.id("reply"), text: refusal });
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
    if (begin.mode === "voice" && !this.#listen(live)) return;
    this.#remember(begin.id);
    this.#live.set(begin.id, live);
    this.#wait(live);
    this.#shared.touch();
  }

  #remember(id: string): void {
    this.#seen.add(id);
    if (this.#seen.size <= MOST_REMEMBERED) return;
    const [oldest] = this.#seen;
    if (oldest !== undefined) this.#seen.delete(oldest);
  }

  /** Starting to talk stops a reply that is playing (TLK-2.c). The sound goes to the speech engine and nowhere else. */
  #listen(live: Live): boolean {
    const { guard, ports, talk } = this.#shared;
    this.#parts.voice.hush();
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

  #hear(live: Live, { sequence, samples }: Phase<"audio">): void {
    const { stream } = live;
    if (!stream || sequence <= live.sequence) return;
    live.sequence = sequence;
    this.#shared.guard.attempt("speech.hear", () => stream.hear(samplesOf(samples)));
  }

  /** Words while the person still speaks (TLK-3.b). */
  #words(live: Live, heard: Heard): void {
    if (this.#live.get(live.begin.id) !== live) return;
    live.recorder.heard(heard);
    if (live.hasEnded || heard.text.trim() === "") return;
    const { id } = live.begin;
    const text = safeSaid(heard.text, this.#shared.settings().privacy.mask);
    this.#shared.talk.you({ id: echoId(id), remarkId: live.root, text, final: false });
  }

  async #end(live: Live, end: Phase<"end">): Promise<void> {
    if (live.hasEnded) return;
    live.hasEnded = true;
    live.end = end;
    live.stopWaiting();
    live.recorder.take(end);
    this.#shared.touch();
    this.#showWaiting(live);
    const last = this.#lastWords(live);
    this.#closing += 1;
    await this.#inOrder(async () => {
      const isWhole = await last;
      this.#closing -= 1;
      if (this.#live.get(live.begin.id) === live) this.#close(live, end, isWhole);
    });
  }

  /** A spoken remark says after a moment that it is still written down. A typed one that waits behind it shows its words. */
  #showWaiting(live: Live): void {
    const { ports, talk } = this.#shared;
    const { id } = live.begin;
    if (live.stream) {
      live.stopWaiting = ports.timers.after(WRITING_SHOWN_AFTER_MS, () => {
        live.isShownWriting = true;
        talk.exploroo({ id: noticeId(id), remarkId: live.root, text: SAYS.remark.writing, final: false });
      });
      return;
    }
    const typed = live.recorder.finish();
    if (this.#closing === 0 || hasNoWords(typed)) return;
    const text = safeSaid(typed.words.text, this.#shared.settings().privacy.mask);
    talk.you({ id: echoId(id), remarkId: live.root, text, final: false });
  }

  /** The remark is over. Without the last words it is kept with what there is, and the person is told (SPD-3.c). */
  #close(live: Live, end: Phase<"end">, isWhole: boolean): void {
    const { id } = live.begin;
    const { talk } = this.#shared;
    live.stopWaiting();
    this.#live.delete(id);
    const heard = live.recorder.finish();
    const isEmpty = hasNoWords(heard);
    if (isEmpty && isWhole) {
      this.#nothingSaid(live);
      return;
    }
    // SEC-5.c: masked here, before the AI, the journal and the draft get the words.
    const remark = { ...heard, words: safeWords(heard.words, this.#shared.settings().privacy.mask) };
    const lost = isEmpty ? "all" : "end";
    const joined = this.#parts.finished(remark, live.root, end.at, isWhole ? undefined : lost);
    if (remark.words.text !== "") talk.you({ id: echoId(id), remarkId: joined, text: remark.words.text });
    if (isWhole) this.#writtenDown(live);
    else
      talk.exploroo({
        id: noticeId(id),
        remarkId: joined,
        text: isEmpty ? SAYS.remark.unwritten : SAYS.remark.cut,
      });
  }

  #writtenDown(live: Live): void {
    if (live.isShownWriting) this.#shared.talk.gone(noticeId(live.begin.id));
    live.isShownWriting = false;
  }

  /** True when the speech engine gave its last words. A stream that is late or broken is closed. */
  async #lastWords({ stream, recorder }: Live): Promise<boolean> {
    if (!stream) return true;
    const { guard } = this.#shared;
    const heard = await guard.within("speech.finish", LAST_WORDS_WITHIN_MS, () => stream.finish(), undefined);
    if (heard) recorder.heard({ ...heard, final: true });
    else guard.attempt("speech.cancel", () => stream.cancel());
    return heard !== undefined;
  }

  /** Said plainly, and no AI is asked. */
  #nothingSaid(live: Live): void {
    const { talk, ports } = this.#shared;
    this.#takeBack(live);
    talk.exploroo({ id: ports.clock.id("reply"), remarkId: live.root, text: SAYS.remark.empty });
    this.#shared.touch();
  }

  #cancel(live: Live): void {
    live.hasEnded = true;
    live.stopWaiting();
    this.#live.delete(live.begin.id);
    const { stream } = live;
    if (stream) this.#shared.guard.attempt("speech.cancel", () => stream.cancel());
    this.#takeBack(live);
    this.#shared.touch();
  }

  /** Words that were shown while speaking leave the panel, because the remark was thrown away. */
  #takeBack(live: Live): void {
    this.#shared.talk.gone(echoId(live.begin.id));
    this.#writtenDown(live);
  }
}
