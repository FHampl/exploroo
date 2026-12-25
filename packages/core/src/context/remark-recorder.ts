/** Collects the messages of one remark and turns them into the person's words with numbered marks. */
import type { Mark, Place, RemarkMessage, View, Words } from "@exploroo/protocol";
import type { Heard } from "../ports.js";
import { placeMarks, type Rest } from "./place-marks.js";

type Begin = Extract<RemarkMessage, { phase: "begin" }>;

export interface Remark {
  id: string;
  mode: "voice" | "text";
  place: Place;
  view: View;
  /** Set when it answers a question or corrects a draft. */
  about?: { kind: "ask" | "draft"; id: string };
  startedAt: number;
  words: Words;
  /** Heard while the microphone stayed on. */
  handsFree?: true;
}

const LONGEST_TEXT = 8000;

/** Adds the marks at the end and shortens the words before it would lose a mark. */
function append(text: string, marks: Mark[]): string {
  const tail = marks.map((mark) => `[${mark.number}]`).join(" ");
  if (!tail) return text;
  const room = LONGEST_TEXT - tail.length - 1;
  const words = text.trimEnd().slice(0, room);
  return words ? `${words} ${tail}` : tail;
}

function isNamedIn(text: string, mark: Mark): boolean {
  return text.includes(`[${mark.number}]`);
}

export class RemarkRecorder {
  readonly #begin: Begin;
  readonly #marks = new Map<number, Mark>();
  readonly #rests: Rest[] = [];
  #heard: Heard | undefined;
  #typed = "";
  #isHandsFree = false;

  constructor(begin: Begin) {
    this.#begin = begin;
  }

  /** Takes a mark, a rest or the end. Sound goes to the speech engine and comes back through `heard`. */
  take(message: RemarkMessage): void {
    if (message.id !== this.#begin.id) return;
    if (message.phase === "mark") this.#marks.set(message.mark.number, message.mark);
    if (message.phase === "rest") this.#rests.push({ at: message.at, target: message.target });
    if (message.phase === "end") this.#typed = message.text ?? "";
    if (message.phase === "listen") this.#isHandsFree = true;
  }

  /** The newest words of the speech engine. Late partial words never replace the final ones. */
  heard(heard: Heard): void {
    if (this.#heard?.final && !heard.final) return;
    this.#heard = heard;
  }

  finish(): Remark {
    const { id, mode, place, view, about, at } = this.#begin;
    const words = mode === "voice" ? this.#spoken() : this.#written(this.#typed);
    const handsFree = this.#isHandsFree ? { handsFree: true as const } : {};
    return { id, mode, place, view, ...(about ? { about } : {}), startedAt: at, words, ...handsFree };
  }

  #written(text: string): Words {
    const marks = [...this.#marks.values()].sort((a, b) => a.number - b.number);
    const loose = marks.filter((mark) => !isNamedIn(text, mark));
    return { text: append(text, loose), spoken: this.#begin.mode === "voice", marks };
  }

  #spoken(): Words {
    // Some engines give words without times. Then the marks can only follow the text.
    if (!this.#heard?.words.length) return this.#written(this.#heard?.text || this.#typed);
    const { text, marks } = placeMarks(this.#heard, [...this.#marks.values()], this.#rests);
    if (text.length <= LONGEST_TEXT) return { text, spoken: true, marks };
    const cut = text.slice(0, LONGEST_TEXT - 100);
    return {
      text: append(
        cut,
        marks.filter((mark) => !isNamedIn(cut, mark)),
      ),
      spoken: true,
      marks,
    };
  }
}
