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

export class Voice {
  readonly #speaker: Speaker;
  readonly #guard: Guard;
  /** Changes with every new reply and every hush, so nothing of an old reply is said later. */
  #reply = 0;
  #said = 0;
  #isMute = true;
  #last: Promise<void> = Promise.resolve();

  constructor(speaker: Speaker, guard: Guard) {
    this.#speaker = speaker;
    this.#guard = guard;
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
    for (const sentence of ready.slice(this.#said)) this.#say(sentence);
    this.#said = Math.max(this.#said, ready.length);
  }

  /** One more thing worth hearing, such as a question, while the two sentences are not used up. */
  add(text: string): void {
    if (this.#isMute || this.#said >= MOST_SENTENCES) return;
    this.#said += 1;
    this.#say(text);
  }

  /** The person starts to talk: stop now, and say nothing more of this reply (TLK-2.c). */
  hush(): void {
    this.#reply += 1;
    this.#isMute = true;
    this.#guard.attempt("speaker.hush", () => this.#speaker.hush());
  }

  #say(sentence: string): void {
    const reply = this.#reply;
    const say = async () => {
      if (reply !== this.#reply) return;
      await this.#guard.within("speaker.say", SAY_WITHIN_MS, () => this.#speaker.say(sentence), undefined);
    };
    this.#last = this.#last.then(say);
  }
}
