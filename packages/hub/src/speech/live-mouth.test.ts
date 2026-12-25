/** Speaks with the built process and the real natural voice, and lets the real ear write down what it says. By hand, or where both packs are. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildPrograms } from "../runtime/testing/hub-box.js";
import { LocalSpeech } from "./engine.js";
import { RATE, SPOKEN_RATE, unpackSamples } from "./messages.js";
import { Mouth } from "./mouth.js";
import { speakerOf } from "./natural.js";
import { PACKS, type Pack, SPEAKING } from "./pack-list.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const FOLDER = process.env.EXPLOROO_TEST_PACKS ?? here("../../../../spikes/voice/models/installed");
const isHere = (pack: Pack | undefined) =>
  pack !== undefined && existsSync(join(FOLDER, pack.id, "pack.json"));
const [listening] = PACKS;
const [speaking] = SPEAKING;

/** Every word here is one an app shows, and one the model alone would leave out or stumble over. */
const SENTENCES: [said: string, heard: RegExp][] = [
  ["Logged. It is in the tracker.", /^logged\W+it is in the tracker/i],
  ["The total says $1,254.00, but the quote says $1,284.00.", /1,?254\D.*1,?284\D/],
  ["The dropdown in the modal ignores the webhook URL.", /drop ?down in the modal ignores the webhook url/i],
  ["The API returns a 404 error.", /the api returns a (404|four oh four) error/i],
  [
    "The username field on the login page overlaps the signup button.",
    /username.*login.*sign-?\s?up button/i,
  ],
];

describe.skipIf(!isHere(listening) || !isHere(speaking))("the natural voice", () => {
  let built: Awaited<ReturnType<typeof buildPrograms>>;
  let mouth: Mouth;
  let ear: LocalSpeech;
  beforeAll(async () => {
    built = await buildPrograms();
    const program = [join(built.folder, "speech.js")];
    const at = (pack: Pack | undefined) => (pack ? { pack, folder: join(FOLDER, pack.id) } : undefined);
    mouth = new Mouth({ installed: async () => at(speaking), note: () => {}, program });
    ear = new LocalSpeech({
      packs: { installed: async () => at(listening), isMissing: false },
      note: () => {},
      program,
    });
    await Promise.all([mouth.prepare(), ear.prepare()]);
    // Loads the model and says nothing of it.
    await speak("Ready.");
  }, 60_000);
  afterAll(async () => {
    await Promise.all([mouth?.rest(), ear?.rest()]);
    await built?.remove();
  });

  async function speak(text: string) {
    const pieces: Float32Array[] = [];
    const speaker = speakerOf(undefined) ?? { speaker: 0, gain: 1 };
    const end = await new Promise((resolve) =>
      mouth.say(text, text, speaker, (piece) => {
        pieces.push(unpackSamples(piece.samples));
        if (piece.end) resolve(piece.end);
      }),
    );
    return { end, samples: Float32Array.from(pieces.flatMap((piece) => [...piece])) };
  }

  async function wordsOf(samples: Float32Array): Promise<string> {
    const step = SPOKEN_RATE / RATE;
    const sound = Int16Array.from({ length: Math.floor(samples.length / step) - 1 }, (_, at) => {
      const [before, part] = [Math.floor(at * step), (at * step) % 1];
      const value = (samples[before] ?? 0) * (1 - part) + (samples[before + 1] ?? 0) * part;
      return Math.round(value * 0x7fff);
    });
    const stream = ear.listen(() => {});
    stream.hear(sound);
    return (await stream.finish()).text;
  }

  test("[TLK-2.e] says every word of what an app shows,", async () => {
    for (const [said, expected] of SENTENCES) {
      const { end, samples } = await speak(said);
      const heard = await wordsOf(samples);
      expect(end).toBe("done");
      expect(heard).toMatch(expected);
    }
  }, 60_000);
});
