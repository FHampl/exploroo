/** What the worker and the hidden document with the microphone say to each other. */

export const MIC_PORT = "microphone";
export const MIC_PAGE = "offscreen.html";

export type ToMic =
  /** `startedAt` is the moment of the press. Silence fills the time until the microphone is open. */
  | { type: "open"; key: string; startedAt: number }
  | { type: "close"; key: string }
  /** Exploroo speaks, or is silent again. It must not take its own words for the person's. */
  | { type: "speaking"; on: boolean }
  /** A piece of the sound of a sentence, in order. The sentences play one after the other. */
  | { type: "play"; key: string; samples: string; isLast: boolean }
  | { type: "silence" }
  /** The worker has passed this piece on. */
  | { type: "got"; key: string; sequence: number };

export type FromMic =
  /** The first sound is being recorded. */
  | { type: "opened"; key: string }
  /** `ask`: the person was never asked. `refused`: no permission, or no microphone. */
  | { type: "not-opened"; key: string; why: "ask" | "refused" }
  | { type: "audio"; key: string; sequence: number; samples: string }
  | { type: "level"; key: string; level: number }
  /** The microphone has picked something up for the first time. */
  | { type: "heard"; key: string }
  /** The person talks over Exploroo. Their words from the first one on are on their way. */
  | { type: "interrupted"; key: string }
  /** The whole sentence has been heard. */
  | { type: "played"; key: string }
  /** The last piece has been sent and the microphone is closed. */
  | { type: "closed"; key: string };
