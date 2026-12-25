/** The remarks the engine still works on. An answer to a question joins the remark it was asked about (ISS-4.a). */
import type { Mark } from "@exploroo/protocol";
import type { Remark } from "../context/remark-recorder.js";
import type { Picture } from "../ports.js";
import type { KeptRemark, Said } from "./kept-remark.js";
import { highestMark, shiftMarks } from "./mark-numbers.js";

/** `queued` waits for the AI or is with it, `asking` waits for the person's answer, `kept` waits for a retry. */
export type Stage = "queued" | "asking" | "kept" | "done";

/** What a plug-in added to a remark, for the card. It is data from a program, never instructions. */
export interface PluginNote {
  label: string;
  text: string;
}

export interface Thread extends KeptRemark {
  stage: Stage;
  /** The reply of its turn with the AI. A retry writes over the problem it holds. */
  replyId: string;
  /** The picture of its newest words, in memory until the remark is drafted. */
  fresh?: Picture | undefined;
  /** Over when the picture came and the plug-ins answered, or when the short wait for them ended. */
  soon: Promise<void>;
  /** Missing until the plug-ins that run with a remark were asked. */
  notes?: readonly PluginNote[];
  /** The AI that has read this remark's card. Another one needs all of its words again. */
  knownBy?: object;
  /** When its last words ended, in the surface's time. Missing after a restart. */
  endedAt?: number;
}

const MOST_DONE = 30;
const LONGEST_TEXT = 8000;

export function toKept(thread: Thread): KeptRemark {
  const { id, said, corrects, question, path, trouble, troubleTotal, pictures } = thread;
  return {
    id,
    said,
    path,
    trouble,
    troubleTotal,
    pictures,
    ...(corrects === undefined ? {} : { corrects }),
    ...(question === undefined ? {} : { question }),
  };
}

export const allMarks = (thread: KeptRemark): Mark[] =>
  thread.said.flatMap(({ remark }) => remark.words.marks);

function newest(thread: KeptRemark): Said {
  const last = thread.said.at(-1);
  if (!last) throw new Error("A remark without words was kept.");
  return last;
}

export const wasSpoken = (thread: KeptRemark) => newest(thread).remark.words.spoken;
/** An open microphone would hear the answer and take it for the person's words (TLK-7.c). */
export const wantsVoice = (thread: KeptRemark) => wasSpoken(thread) && !newest(thread).remark.handsFree;

/** The newest words under the id the AI knows the remark by. */
export function cardRemark(thread: KeptRemark): Remark {
  return { ...newest(thread).remark, id: thread.id };
}

/** Everything said in this remark as one, for an AI that has not read the earlier words. */
export function joinedRemark(thread: KeptRemark): Remark {
  const remark = wholeRemark(thread);
  const text = thread.said.map((said) => said.remark.words.text).join("\n");
  return { ...remark, words: { ...remark.words, text: text.slice(0, LONGEST_TEXT) } };
}

/** The same, with every mark of the remark, for the AI's questions about one of them. */
export function wholeRemark(thread: KeptRemark): Remark {
  const remark = cardRemark(thread);
  return { ...remark, words: { ...remark.words, marks: allMarks(thread) } };
}

/** Under which id and number the surface knows a mark. */
export function surfaceMark(
  thread: KeptRemark,
  number: number,
): { remarkId: string; markNumber: number } | undefined {
  const said = thread.said.find(({ remark }) => remark.words.marks.some((mark) => mark.number === number));
  return said && { remarkId: said.surfaceId, markNumber: number - said.offset };
}

/** Adds words to a remark. Their marks are numbered on from the ones it has. */
export function joinSaid(thread: KeptRemark, remark: Remark): void {
  const offset = highestMark(thread.said.map((said) => said.remark.words));
  thread.said.push({
    surfaceId: remark.id,
    offset,
    remark: { ...remark, words: shiftMarks(remark.words, offset) },
  });
}

export class Threads {
  readonly #all = new Map<string, Thread>();

  add(thread: Thread): void {
    this.#all.set(thread.id, thread);
    const done = [...this.#all.values()].filter(({ stage }) => stage === "done");
    for (const old of done.slice(0, Math.max(0, done.length - MOST_DONE))) this.#all.delete(old.id);
  }

  get(id: string): Thread | undefined {
    return this.#all.get(id);
  }

  /** Not drafted yet: with the AI, waiting for an answer, or kept for a retry. */
  get open(): Thread[] {
    return [...this.#all.values()].filter(({ stage }) => stage !== "done");
  }

  isOpen(id: string): boolean {
    const thread = this.#all.get(id);
    return thread !== undefined && thread.stage !== "done";
  }

  /** Empties the memory of what is finished. */
  forgetDone(): void {
    for (const [id, thread] of this.#all) if (thread.stage === "done") this.#all.delete(id);
  }
}
