/** Speech on this device: words from sound, replies aloud, and the packs both need. */
import type { Result, Speaker, SpeechEngine, VoicePacks } from "@exploroo/core";
import { Refusal } from "../platform/index.js";

export interface SpeechParts {
  /** The folder of the packs. */
  packs: string;
}

export interface Speech {
  engine: SpeechEngine;
  packs: VoicePacks & {
    /** Frees the disk. Fine when there was nothing. */
    remove(language: string): Promise<Result<undefined>>;
  };
  speaker: Speaker;
}

const NOT_YET = "Voice is not part of this version yet.";
const TYPE = "Type your remarks. Everything else works the same.";

/** Says honestly that there is no voice, until the engine moves in here. */
export function createSpeech(_parts: SpeechParts): Speech {
  return {
    engine: {
      listen() {
        throw new Refusal(NOT_YET, TYPE);
      },
    },
    packs: {
      health: async () => ({ ready: false, says: NOT_YET, fix: TYPE }),
      install: async () => ({ ok: false, problem: NOT_YET, fix: TYPE }),
      remove: async () => ({ ok: true, value: undefined }),
    },
    speaker: { say: async () => {}, hush() {} },
  };
}
