/** Replies are said by the surface, with a voice of the browser that lives on the device. The hub makes no sound. */
import type { Speaker } from "@exploroo/core";
import type { FromHub, Settings } from "@exploroo/protocol";

const MOST = 2000;

export function createSpeaker(settings: () => Settings["speech"], send: (message: FromHub) => void): Speaker {
  return {
    async say(text) {
      const { language, voice } = settings();
      send({ type: "say", text: text.slice(0, MOST), language, ...(voice ? { voice } : {}) });
    },
    hush: () => send({ type: "hush" }),
  };
}
