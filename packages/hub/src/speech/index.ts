/** Speech on this device: words from sound, the packs that takes, and replies that the surface says aloud. */
import type { Speaker, SpeechEngine, VoicePacks } from "@exploroo/core";
import type { FromHub, Settings } from "@exploroo/protocol";
import type { Log } from "../platform/index.js";
import { BothPacks } from "./both-packs.js";
import { LocalSpeech } from "./engine.js";
import { thisMachine } from "./machine.js";
import { Mouth } from "./mouth.js";
import { PACKS, SPEAKING } from "./pack-list.js";
import { PackStore } from "./packs.js";
import { createSpeaker } from "./speaker.js";

export interface SpeechParts {
  /** The folder of the packs. */
  packs: string;
  settings(): Settings["speech"];
  send(message: FromHub): void;
  note: Log["note"];
}

export interface Speech {
  engine: SpeechEngine;
  /** Also what an install would bring, and removing, which is fine when there was nothing. */
  packs: VoicePacks & Pick<BothPacks, "offer" | "remove">;
  speaker: Speaker;
}

export function createSpeech({ packs: folder, settings, send, note }: SpeechParts): Speech {
  const machine = thisMachine();
  const ears = new PackStore({ folder, packs: PACKS, machine, release: () => listening.rest() });
  const voices = new PackStore({ folder, packs: SPEAKING, machine, release: () => mouth.rest() });
  const listening: LocalSpeech = new LocalSpeech({ packs: ears, note });
  const mouth: Mouth = new Mouth({ installed: () => voices.installed(), note });
  const isNatural = async (language: string) => (await voices.installed(language)) !== undefined;
  return {
    engine: {
      listen: (onWords) => listening.listen(onWords),
      async prepare() {
        await Promise.all([listening.prepare(), mouth.prepare()]);
      },
    },
    packs: new BothPacks(ears, voices),
    speaker: createSpeaker({ settings, send, isNatural, mouth }),
  };
}
