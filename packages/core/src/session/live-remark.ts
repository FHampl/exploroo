/** One remark while it is made: what is known of it before it has become a remark. */
import type { RemarkMessage } from "@exploroo/protocol";
import type { Remark, RemarkRecorder } from "../context/remark-recorder.js";
import type { SpeechStream } from "../ports.js";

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
export const echoId = (remarkId: string) => `said-${remarkId}`;
export const noticeId = (remarkId: string) => `heard-${remarkId}`;

/** Keeps the newest ids, so a message sent twice starts nothing twice, and the memory stays small. */
export function remember(seen: Set<string>, id: string, most: number): void {
  seen.add(id);
  const [oldest] = seen;
  if (seen.size > most && oldest !== undefined) seen.delete(oldest);
}
