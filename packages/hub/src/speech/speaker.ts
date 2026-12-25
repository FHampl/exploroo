/** Replies are played by the surface. The hub makes their sound when the natural voice is here, else the browser speaks. */
import { randomUUID } from "node:crypto";
import type { Speaker } from "@exploroo/core";
import type { FromHub, Settings } from "@exploroo/protocol";
import type { Mouth } from "./mouth.js";
import { speakerOf } from "./natural.js";

const MOST = 2000;

export interface SpeakerParts {
  settings(): Settings["speech"];
  send(message: FromHub): void;
  /** Whether the natural voice is here for a language. */
  isNatural(language: string): Promise<boolean>;
  mouth: Pick<Mouth, "say" | "hush">;
}

export function createSpeaker({ settings, send, isNatural, mouth }: SpeakerParts): Speaker {
  let hushes = 0;
  return {
    async say(whole) {
      const { language, voice } = settings();
      const text = whole.slice(0, MOST);
      const before = hushes;
      const speaker = speakerOf(voice);
      const isHere = speaker !== undefined && (await isNatural(language).catch(() => false));
      if (before !== hushes) return;
      if (speaker === undefined || !isHere) {
        send({ type: "say", text, language, ...(voice && speaker === undefined ? { voice } : {}) });
        return;
      }
      const id = randomUUID();
      send({ type: "say", text, language, soundId: id });
      mouth.say(id, text, speaker, (piece) => send({ type: "sound", id, ...piece }));
    },
    hush() {
      hushes += 1;
      mouth.hush();
      send({ type: "hush" });
    },
  };
}
