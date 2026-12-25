/** Tries an AI by hand on the sample cards: prints what it said, what it handed in and how fast. Costs a little. */
/*
 * From packages/hub: node --import ./src/ai/testing/run-ts.mjs src/ai/live/try.ts claude-code 3
 * After the id of the AI and the number of runs, `model=`, `card=` and `picture=` (a PNG) are optional.
 * With Codex, set CODEX_HOME to a throwaway folder that holds a link to your auth.json.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type AiPrompt, defaultSettings, instructions, PolicyGate } from "@exploroo/core";
import { createKeychain, explorooPaths, openLocalSocket, readLimited } from "../../platform/index.js";
import { openAi } from "../index.js";
import { abilities, SAMPLE_CARDS, type SampleCard } from "./cards.js";
import { tryDesk } from "./desk.js";

const [id = "claude-code", runs = "1", ...more] = process.argv.slice(2);
const given = Object.fromEntries(more.map((one) => one.split(/=(.*)/s).slice(0, 2)));
const say = (text: string) => process.stdout.write(`${text}\n`);
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const all = { ...defaultSettings(), ai: id };
const known = all.ais[id];
if (!known) throw new Error(`No AI is named ${id}.`);
const settings = { ...known, ...(given.model ? { model: given.model } : {}) };
/** An agent with throwaway settings, so that trying it leaves your own alone. */
const agentEnv = Object.fromEntries(
  ["CODEX_HOME", "CLAUDE_CONFIG_DIR"].flatMap((name) =>
    process.env[name] ? [[name, process.env[name]]] : [],
  ),
);
const gate = new PolicyGate({ settings: () => all });
const socket = await openLocalSocket(explorooPaths().run);
const png = given.picture ? await readLimited(given.picture, 2_000_000) : undefined;
const picture =
  png && ({ format: "image/png", data: png.toString("base64"), width: 1000, height: 625 } as const);
const text = instructions({
  appName: "Exploroo",
  words: all.issue.words,
  habits: [],
  replyLength: "short",
  abilities,
  destinationLabel: "Markdown file",
});

interface Times {
  first: number | undefined;
  draft: number | undefined;
  end: number;
}

async function remark(
  adapter: ReturnType<typeof openAi>,
  sample: SampleCard,
  desk: ReturnType<typeof tryDesk>,
) {
  const prompt: AiPrompt = {
    remarkId: sample.input.remark.id,
    card: sample.card,
    ...(picture && sample.id === "mismatch" ? { picture } : {}),
  };
  const from = Date.now();
  desk.came.length = 0;
  let first: number | undefined;
  let said = "";
  for await (const event of adapter.send(prompt, AbortSignal.timeout(90_000))) {
    if (event.type === "failed") say(`   FAILED ${event.problem} ${event.fix ?? ""}`);
    else {
      first ??= Date.now() - from;
      said += event.text;
    }
  }
  const handed = desk.came.find(({ name }) => /^(submit|ask|propose)/.test(name));
  const times: Times = { first, draft: handed && handed.at - from, end: Date.now() - from };
  say(`\n## ${sample.id} (expected: ${sample.expect})`);
  say(`   first text ${times.first} ms, handed in ${times.draft} ms, end ${times.end} ms`);
  say(`   says: ${JSON.stringify(said)}`);
  for (const { name, input, ok, at } of desk.came) {
    say(`   ${ok ? "" : "NOT ACCEPTED "}${name} at ${at - from} ms: ${JSON.stringify(input)}`);
  }
  return times;
}

const median = (values: (number | undefined)[]) =>
  values.filter((one) => one !== undefined).sort((a, b) => a - b)[Math.floor(values.length / 2)];

const cards = SAMPLE_CARDS.filter((one) => !given.card || given.card.split(",").includes(one.id));
const measured = new Map<string, Times[]>(cards.map((one) => [one.id, []]));
for (let run = 1; run <= Number(runs); run++) {
  const desk = tryDesk();
  const adapter = openAi(settings, {
    gate,
    openHook: () => ({ ok: false, problem: "Nothing is delivered here." }),
    keychain: createKeychain(),
    socket,
    agentEnv,
    emptyFolder: join(explorooPaths().data, "empty"),
    bridgeArgs: [
      "--import",
      new URL("../testing/run-ts.mjs", import.meta.url).href,
      here("../tool-bridge.ts"),
    ],
  });
  const from = Date.now();
  const health = await adapter.start({ instructions: text, tools: desk.tools });
  say(
    `\n# ${settings.label} ${settings.model ?? ""}, run ${run}: ${health.says} ${health.fix ?? ""} ${Date.now() - from} ms`,
  );
  if (health.ready) for (const one of cards) measured.get(one.id)?.push(await remark(adapter, one, desk));
  await adapter.stop();
}
say("\ncard | first text | handed in (median ms, then all)");
for (const [card, times] of measured) {
  const row = (pick: (one: Times) => number | undefined) =>
    `${median(times.map(pick))} (${times.map((one) => pick(one) ?? "-").join(", ")})`;
  say(`${card} | ${row(({ first }) => first)} | ${row(({ draft }) => draft)}`);
}
await socket.close();
