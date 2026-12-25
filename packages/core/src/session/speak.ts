/** Says a reply aloud: its first sentences as they become complete, two at most, and silent at once when asked. */
import type { Speaker } from "../ports.js";
import type { Guard } from "./guard.js";

const MOST_SENTENCES = 2;
/** Longer than any two sentences take to say. */
const SAY_WITHIN_MS = 60_000;
const SENTENCE_END = /[.!?…]+["')\]]*(?=\s|$)/g;

/**
 * The complete sentences of a text. While words still arrive, an end at the very end does not count:
 * "30." may go on as "30.00".
 */
export function sentences(text: string, isWhole: boolean): string[] {
  const found: string[] = [];
  let from = 0;
  for (const end of text.matchAll(SENTENCE_END)) {
    const until = end.index + end[0].length;
    if (until === text.length && !isWhole) break;
    found.push(text.slice(from, until).trim());
    from = until;
  }
  const rest = text.slice(from).trim();
  if (isWhole && rest) found.push(rest);
  return found.filter(Boolean);
}

/** A sentence waits its turn in the browser and is then said, so its echo can come much later. */
const OWN_FOR_MS = 20_000;
const MOST_SPOKEN = 6;

/** Words between single spaces, so that only whole words match. */
const plain = (text: string) =>
  ` ${
    text
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.join(" ") ?? ""
  } `;

export class Voice {
  readonly #speaker: Speaker;
  readonly #guard: Guard;
  /** Changes with every new reply, so nothing of an old one is said later. */
  #reply = 0;
  /** Changes with every hush, so nothing that waited for its turn is said after it. */
  #hushes = 0;
  #said = 0;
  #isMute = true;
  #last: Promise<void> = Promise.resolve();
  /** What was said last, to know it again when the microphone picks it up. */
  #spoken: { text: string; at: number }[] = [];
  /** Set while the person talks. Nobody is talked over (TLK-7.c). */
  #silence: { over: Promise<void>; end(): void } | undefined;

  readonly #now: () => number;

  constructor(speaker: Speaker, guard: Guard, now: () => number) {
    this.#speaker = speaker;
    this.#guard = guard;
    this.#now = now;
  }

  /** A new reply begins. It is said aloud only for a spoken remark (TLK-2.a, TLK-2.b). */
  begin(aloud: boolean): void {
    this.#reply += 1;
    this.#said = 0;
    this.#isMute = !aloud;
  }

  /** The whole reply so far. Says each sentence that became complete, two at most (TLK-2.d). */
  hear(text: string, isWhole: boolean): void {
    if (this.#isMute) return;
    const ready = sentences(text, isWhole).slice(0, MOST_SENTENCES);
    for (const sentence of ready.slice(this.#said)) this.#sayOfReply(sentence);
    this.#said = Math.max(this.#said, ready.length);
  }

  /** One more thing worth hearing, such as a question, while the two sentences are not used up. */
  add(text: string): void {
    if (this.#isMute || this.#said >= MOST_SENTENCES) return;
    this.#said += 1;
    this.#sayOfReply(text);
  }

  /** Something of Exploroo's own, beside the reply the AI may be in. */
  announce(text: string): void {
    this.#say(text, () => true);
  }

  /** What is still to be said waits until the person has paused. */
  personTalks(isTalking: boolean): void {
    if (!isTalking) {
      this.#silence?.end();
      this.#silence = undefined;
    } else if (!this.#silence) {
      let end = () => {};
      const over = new Promise<void>((resolve) => {
        end = resolve;
      });
      this.#silence = { over, end };
    }
  }

  /**
   * These words are a piece of what Exploroo has just said itself. Nothing it says may come back as a remark, and least
   * of all as an order (SEC-7.c).
   */
  isOwn(words: string): boolean {
    const heard = plain(words);
    const since = this.#now() - OWN_FOR_MS;
    return heard.trim() !== "" && this.#spoken.some(({ text, at }) => at >= since && text.includes(heard));
  }

  /** The person starts to talk: stop now, and say nothing more of this reply (TLK-2.c). */
  hush(): void {
    this.#reply += 1;
    this.#hushes += 1;
    this.#isMute = true;
    this.#guard.attempt("speaker.hush", () => this.#speaker.hush());
  }

  #sayOfReply(sentence: string): void {
    const reply = this.#reply;
    this.#say(sentence, () => reply === this.#reply);
  }

  #say(sentence: string, isWanted: () => boolean): void {
    const hushes = this.#hushes;
    const say = async () => {
      while (this.#silence) await this.#silence.over;
      if (hushes !== this.#hushes || !isWanted()) return;
      this.#spoken = [...this.#spoken, { text: plain(sentence), at: this.#now() }].slice(-MOST_SPOKEN);
      await this.#guard.within("speaker.say", SAY_WITHIN_MS, () => this.#speaker.say(sentence), undefined);
    };
    this.#last = this.#last.then(say);
  }
}
