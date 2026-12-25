/** From the words to the first sound of the natural voice, the slowest of a few. Only where its pack is. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const load = (path) => import(new URL(`../${path}`, import.meta.url));

export async function firstSound() {
  const { Mouth } = await load("packages/hub/src/speech/mouth.ts");
  const { SPEAKING } = await load("packages/hub/src/speech/pack-list.ts");
  const [pack] = SPEAKING;
  const packs = process.env.EXPLOROO_PACKS ?? at("spikes/voice/models/installed");
  const folder = join(packs, pack.id);
  if (!existsSync(join(folder, "pack.json"))) return [];
  const program = [at("packages/hub/dist/speech.js")];
  const mouth = new Mouth({ installed: async () => ({ pack, folder }), note: () => {}, program });
  const speak = (text) =>
    new Promise((resolve) => {
      const from = performance.now();
      let first;
      mouth.say(text, text, { speaker: 3, gain: 1 }, ({ end }) => {
        first ??= performance.now() - from;
        if (end) resolve(first);
      });
    });
  try {
    await speak("Ready.");
    const said = [
      "I see it: the order total says $1,254.00, but the quote says $1,284.00.",
      "That looks like a bug to me, so I drafted one with the page and the numbers in it.",
      "Logged. It is in the tracker.",
    ];
    const times = [];
    for (const text of said) times.push(await speak(text));
    return [["Words to the first sound of a reply", Math.max(...times), 1500, "ms"]];
  } finally {
    await mouth.rest();
  }
}
