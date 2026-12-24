/** Takes remarks as they are made: words, sound, marks. Capture never waits for the AI (SPD-2.a). */
import type { RemarkMessage } from "@exploroo/protocol";
import { type Remark, RemarkRecorder } from "../context/remark-recorder.js";
import type { Heard, SpeechStream } from "../ports.js";
import { safeMark, safePlace, safeSaid, safeTarget, safeWords } from "./mask-intake.js";
import type { Shared } from "./shared.js";
import type { Voice } from "./speak.js";
import { SAYS } from "./words.js";

type Phase<P extends RemarkMessage["phase"]> = Extract<RemarkMessage, { phase: P }>;

/** A remark that stops arriving is ended with what came, so the state never hangs on "listening". */
const SILENT_MS = 20_000;
const LAST_WORDS_WITHIN_MS = 5000;
const MOST_REMEMBERED = 500;

interface Live {
  begin: Phase<"begin">;
  /** The remark these words belong to: itself, or the one whose question they answer. */
  root: string;
  recorder: RemarkRecorder;
  stream?: SpeechStream;
  sequence: number;
  hasEnded: boolean;
  stopWaiting(): void;
}

export interface IntakeParts {
  voice: Voice;
  /** Why a remark may not begin here and now, in words for the person. */
  refusal(begin: Phase<"begin">): string | undefined;
  rootOf(begin: Phase<"begin">): string;
  /** `endedAt` is the surface's time, like the times of steps and errors. Gives the remark the words joined. */
  finished(remark: Remark, root: string, endedAt: number): string;
}

/** 16-bit samples, low byte first, as the protocol sends them. */
function samplesOf(base64: string): Int16Array {
  const bytes = atob(base64);
  const samples = new Int16Array(Math.floor(bytes.length / 2));
  for (let index = 0; index < samples.length; index++) {
    samples[index] = (bytes.charCodeAt(index * 2 + 1) << 8) | bytes.charCodeAt(index * 2);
  }
  return samples;
}

const hasNoWords = (remark: Remark) => remark.words.text.replace(/\[\d+\]/g, "").trim() === "";
const echoId = (remarkId: string) => `said-${remarkId}`;

export class RemarkIntake {
  readonly #shared: Shared;
  readonly #parts: IntakeParts;
  readonly #live = new Map<string, Live>();
  /** Ids that were begun before, so a message sent twice starts nothing twice. */
  readonly #seen = new Set<string>();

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

  /** The session stops. A remark without an end is not a remark yet. */
  cancelAll(): void {
    for (const live of [...this.#live.values()]) this.#cancel(live);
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
    live.stopWaiting();
    live.recorder.take(end);
    this.#shared.touch();
    await this.#lastWords(live);
    const { id } = live.begin;
    if (this.#live.get(id) !== live) return;
    this.#live.delete(id);
    const heard = live.recorder.finish();
    if (hasNoWords(heard)) return this.#nothingSaid(live);
    // SEC-5.c: masked here, before the AI, the journal and the draft get the words.
    const remark = { ...heard, words: safeWords(heard.words, this.#shared.settings().privacy.mask) };
    const joined = this.#parts.finished(remark, live.root, end.at);
    this.#shared.talk.you({ id: echoId(id), remarkId: joined, text: remark.words.text });
  }

  async #lastWords({ stream, recorder }: Live): Promise<void> {
    if (!stream) return;
    const { guard } = this.#shared;
    const heard = await guard.within("speech.finish", LAST_WORDS_WITHIN_MS, () => stream.finish(), undefined);
    if (heard) recorder.heard({ ...heard, final: true });
    else guard.attempt("speech.cancel", () => stream.cancel());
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

  /** Words that were shown while speaking are emptied, because the remark was thrown away. */
  #takeBack(live: Live): void {
    const id = echoId(live.begin.id);
    if (this.#shared.talk.has(id)) this.#shared.talk.you({ id, remarkId: live.root, text: "" });
  }
}
