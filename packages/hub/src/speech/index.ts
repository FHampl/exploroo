/** Speech on this device: words from sound, the packs that takes, and replies that the surface says aloud. */
import type { Speaker, SpeechEngine, VoicePacks } from "@exploroo/core";
import type { FromHub, Settings } from "@exploroo/protocol";
import type { Log } from "../platform/index.js";
import { LocalSpeech } from "./engine.js";
import { thisMachine } from "./machine.js";
import { PACKS } from "./pack-list.js";
import { PackStore } from "./packs.js";
import { createSpeaker } from "./speaker.js";

export interface SpeechParts {
  /** The folder of the packs. */
  packs: string;
  settings(): Settings["speech"];
  send(message: FromHub): void;
  note: Log["note"];
  /** Load the model as soon as voice is found ready, which is when a session starts. */
  ahead: boolean;
}

export interface Speech {
  engine: SpeechEngine;
  /** Also what an install would bring, and removing, which is fine when there was nothing. */
  packs: VoicePacks & Pick<PackStore, "offer" | "remove">;
  speaker: Speaker;
}

export function createSpeech({ packs: folder, settings, send, note, ahead }: SpeechParts): Speech {
  const packs = new PackStore({
    folder,
    packs: PACKS,
    machine: thisMachine(),
    release: () => engine.rest(),
  });
  const engine: LocalSpeech = new LocalSpeech({ packs, note });
  const health = async (language: string) => {
    const found = await packs.health(language);
    if (ahead && found.ready) void engine.prepare();
    return found;
  };
  return {
    engine,
    packs: {
      health,
      install: (language, onProgress) => packs.install(language, onProgress),
      offer: (language) => packs.offer(language),
      remove: (language) => packs.remove(language),
    },
    speaker: createSpeaker(settings, send),
  };
}
