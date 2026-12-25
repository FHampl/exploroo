/** Proves that a reply goes to the surface as a message, with the sound of the natural voice or the browser's own. */
import { FromHub } from "@exploroo/protocol";
import { expect, test } from "vitest";
import type { SoundPiece } from "./mouth.js";
import { createSpeaker } from "./speaker.js";

function rig(isHere: boolean) {
  const sent: FromHub[] = [];
  const asked: { text: string; speaker: number }[] = [];
  const set: { voice?: string } = {};
  let tell = (_piece: SoundPiece) => {};
  const speaker = createSpeaker({
    settings: () => ({ language: "en", ...set }),
    send: (message) => void sent.push(FromHub.parse(message)),
    isNatural: async () => isHere,
    mouth: {
      say: (_id, text, { speaker: number }, onPiece) => {
        asked.push({ text, speaker: number });
        tell = onPiece;
      },
      hush: () => {},
    },
  });
  return { speaker, sent, asked, set, tell: (piece: SoundPiece) => tell(piece) };
}

test("[TLK-2.a] [TLK-2.c] a reply and the silence after it are messages the surface understands", async () => {
  const { speaker, sent, set } = rig(false);
  await speaker.say("Drafted.");
  set.voice = "Samantha";
  await speaker.say("x".repeat(3000));
  speaker.hush();
  expect(sent).toEqual([
    { type: "say", text: "Drafted.", language: "en" },
    { type: "say", text: "x".repeat(2000), language: "en", voice: "Samantha" },
    { type: "hush" },
  ]);
});

test("[TLK-2.a] with the natural voice here, its sound follows the words", async () => {
  const { speaker, sent, asked, set, tell } = rig(true);
  await speaker.say("Drafted.");
  tell({ samples: "AAA=" });
  tell({ samples: "", end: "done" });
  const id = expect.any(String);
  expect(sent).toEqual([
    { type: "say", text: "Drafted.", language: "en", soundId: id },
    { type: "sound", id, samples: "AAA=" },
    { type: "sound", id, samples: "", end: "done" },
  ]);
  set.voice = "michael";
  await speaker.say("Again.");
  // Chosen on purpose, so it stays.
  set.voice = "Samantha";
  await speaker.say("Browser.");
  expect(asked.map(({ speaker: number }) => number)).toEqual([3, 16]);
  expect(sent.at(-1)).toEqual({ type: "say", text: "Browser.", language: "en", voice: "Samantha" });
});

test("[TLK-2.c] a sentence that was hushed before it began is not said", async () => {
  const { speaker, sent } = rig(true);
  const saying = speaker.say("Too late.");
  speaker.hush();
  await saying;
  expect(sent).toEqual([{ type: "hush" }]);
});
