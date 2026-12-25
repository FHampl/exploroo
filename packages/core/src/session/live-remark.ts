/** One remark while it is made: what is known of it before it has become a remark. */
import type { RemarkMessage } from "@exploroo/protocol";
import type { Remark, RemarkRecorder } from "../context/remark-recorder.js";
import type { SpeechStream } from "../ports.js";
import type { Shared } from "./shared.js";
import type { Voice } from "./speak.js";
import { orderIn } from "./spoken-order.js";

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
  /** The microphone has picked up more than the quiet of a room. */
  hasSound?: boolean;
  /** The speech engine has heard a first word. */
  hasWords?: boolean;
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
function samplesOf(base64: string): Int16Array {
  const bytes = atob(base64);
  const samples = new Int16Array(Math.floor(bytes.length / 2));
  for (let index = 0; index < samples.length; index++) {
    samples[index] = (bytes.charCodeAt(index * 2 + 1) << 8) | bytes.charCodeAt(index * 2);
  }
  return samples;
}

/** The sound goes to the speech engine and nowhere else. A piece that comes twice is heard once. */
export function hear({ guard }: Shared, live: Live, { sequence, samples }: Phase<"audio">): void {
  const { stream } = live;
  if (!stream || sequence <= live.sequence) return;
  live.sequence = sequence;
  const sound = samplesOf(samples);
  live.hasSound ||= isSound(sound);
  guard.attempt("speech.hear", () => stream.hear(sound));
}

export const hasNoWords = (remark: Remark) => remark.words.text.replace(/\[\d+\]/g, "").trim() === "";
/** Sounds that say nothing, and the stray letter. The speech engine hears both in a quiet room. */
const FILLER = /^(oh|um+|uh+|mm+|mhm|hm+|ah|eh|er|\p{L})$/iu;

/** To an open question, "B" or "mhm" is an answer. */
const isOnlyFiller = ({ root, begin }: Live, { words }: Remark) =>
  root === begin.id &&
  words.marks.length === 0 &&
  words.text.split(/[^\p{L}\p{N}]+/u).every((word) => !word || FILLER.test(word));

/** Of 32,768. Quiet rooms stay below it, and a voice at a microphone is many times louder. */
const SOUND_FROM = 400;

const isSound = (samples: Int16Array) => samples.some((sample) => Math.abs(sample) >= SOUND_FROM);

/** The speech engine makes up a "yeah" or an "oh" in silence, and an open microphone gives it a lot of that. */
export const isImagined = ({ listening, hasSound }: Live) => listening !== undefined && !hasSound;

/** While listening, this leaves nothing behind (TLK-7.d). */
export const isQuiet = (live: Live, remark: Remark) =>
  remark.handsFree === true && (isImagined(live) || hasNoWords(remark) || isOnlyFiller(live, remark));

/** An answer may repeat the question. An order never comes from Exploroo's own mouth (SEC-7.c). */
export const isEcho = (live: Live, remark: Remark, voice: Pick<Voice, "isOwn">) =>
  remark.handsFree === true &&
  (live.root === live.begin.id || orderOf(remark) !== undefined) &&
  voice.isOwn(remark.words.text);

/** An open microphone alone is not talking. A held key is, from the press on. */
export const isTalking = ({ stream, hasEnded, hasWords, listening }: Live) =>
  stream !== undefined && !hasEnded && (hasWords === true || !listening);

/** Something pointed at makes it a remark about the app. Typed words are never an order: the buttons are right there. */
export const orderOf = ({ mode, words }: Remark) =>
  mode === "voice" && words.marks.length === 0 ? orderIn(words.text) : undefined;

/** What is missing when the speech engine's last words never came. */
export const lostOf = (isEmpty: boolean): "all" | "end" => (isEmpty ? "all" : "end");

export const echoId = (remarkId: string) => `said-${remarkId}`;
export const noticeId = (remarkId: string) => `heard-${remarkId}`;

/** Keeps the newest ids, so a message sent twice starts nothing twice, and the memory stays small. */
export function remember(seen: Set<string>, id: string, most: number): void {
  seen.add(id);
  const [oldest] = seen;
  if (seen.size > most && oldest !== undefined) seen.delete(oldest);
}
