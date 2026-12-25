/** One remark while it is made: what is known of it before it has become a remark. */
import type { RemarkMessage } from "@exploroo/protocol";
import type { Remark, RemarkRecorder } from "../context/remark-recorder.js";
import type { SpeechStream } from "../ports.js";
import type { Shared } from "./shared.js";

export type Phase<P extends RemarkMessage["phase"]> = Extract<RemarkMessage, { phase: P }>;

export interface Live {
  begin: Phase<"begin">;
  /** The remark these words belong to: itself, or the one whose question they answer. */
  root: string;
  recorder: RemarkRecorder;
  stream?: SpeechStream;
  sequence: number;
  hasEnded: boolean;
  /** Set when the remark has ended. Its last words may still be on their way. */
  end?: Phase<"end">;
  isShownWriting?: boolean;
  stopWaiting(): void;
  /** Set once the microphone stays on. `said` is what was heard last, to tell a pause by. */
  listening?: { said: string; stopPause(): void };
}

/** On a busy machine the last words can take many seconds. Nothing a person said is given up sooner. */
const LAST_WORDS_WITHIN_MS = 60_000;

/** True when the speech engine gave its last words. A stream that is late or broken is closed. */
export async function lastWords({ guard }: Shared, { stream, recorder }: Live): Promise<boolean> {
  if (!stream) return true;
  const heard = await guard.within("speech.finish", LAST_WORDS_WITHIN_MS, () => stream.finish(), undefined);
  if (heard) recorder.heard({ ...heard, final: true });
  else guard.attempt("speech.cancel", () => stream.cancel());
  return heard !== undefined;
}

/** 16-bit samples, low byte first, as the protocol sends them. */
export function samplesOf(base64: string): Int16Array {
  const bytes = atob(base64);
  const samples = new Int16Array(Math.floor(bytes.length / 2));
  for (let index = 0; index < samples.length; index++) {
    samples[index] = (bytes.charCodeAt(index * 2 + 1) << 8) | bytes.charCodeAt(index * 2);
  }
  return samples;
}

export const hasNoWords = (remark: Remark) => remark.words.text.replace(/\[\d+\]/g, "").trim() === "";
/** Sounds that say nothing, and the stray letter. The speech engine hears both in a quiet room. */
const FILLER = /^(oh|um+|uh+|mm+|mhm|hm+|ah|eh|er|\p{L})$/iu;

/** While listening, this is as good as quiet (TLK-7.d). To an open question, "B" or "mhm" is an answer. */
export const isOnlyFiller = ({ root, begin }: Live, { words }: Remark) =>
  root === begin.id &&
  words.marks.length === 0 &&
  words.text.split(/[^\p{L}\p{N}]+/u).every((word) => !word || FILLER.test(word));

export const echoId = (remarkId: string) => `said-${remarkId}`;
export const noticeId = (remarkId: string) => `heard-${remarkId}`;

/** Keeps the newest ids, so a message sent twice starts nothing twice, and the memory stays small. */
export function remember(seen: Set<string>, id: string, most: number): void {
  seen.add(id);
  const [oldest] = seen;
  if (seen.size > most && oldest !== undefined) seen.delete(oldest);
}
