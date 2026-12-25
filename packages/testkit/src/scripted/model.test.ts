/** The stand-in must speak the provider's language well enough for the hub's real adapter to understand it. */
import { defaultSettings, PolicyGate, type ToolHost } from "@exploroo/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { openAi } from "../../../hub/src/ai/index.js";
import { type ScriptedModel, startScriptedModel } from "./model.js";

let model: ScriptedModel;
let called: { name: string; input: unknown }[] = [];
const tools: ToolHost = {
  async call(name, input) {
    called.push({ name, input });
    return { ok: true, text: "Noted" };
  },
};

beforeEach(async () => {
  called = [];
  model = await startScriptedModel({
    rules: [{ when: "total", moves: [{ say: "It is 30.00 too high." }, { draft: { title: "Total" } }] }],
  });
});
afterEach(() => model.close());

function open() {
  const settings = defaultSettings();
  const gate = new PolicyGate({ settings: () => settings, extraOrigins: () => [model.address] });
  return openAi(
    { via: "api", label: "Model", provider: "anthropic", model: "scripted" },
    {
      gate,
      openHook: () => ({ ok: false, problem: "Not here." }),
      keychain: { get: async () => "made-up" },
      socket: { invite: () => ({ address: "", token: "", cancel: () => {} }) },
      emptyFolder: "/nowhere",
      addresses: { anthropic: model.address },
    },
  );
}

const cardOf = (id: string, words: string) => `Remark ${id}, typed\nThe person: ${words}`;

test("CHO-1.b: a model over an API plays the script through the hub's own adapter, remark after remark", async () => {
  const ai = open();
  expect(await ai.start({ instructions: "Rules", tools })).toMatchObject({ ready: true });
  let said = "";
  for (const [id, words] of [
    ["r1", "The total is wrong"],
    ["r2", "The label is cut off"],
  ] as const) {
    for await (const event of ai.send(
      { remarkId: id, card: cardOf(id, words) },
      new AbortController().signal,
    )) {
      expect(event.type).toBe("text");
      if (event.type === "text") said += event.text;
    }
  }
  await ai.stop();
  expect(said).toContain("It is 30.00 too high.");
  expect(called).toMatchObject([
    { name: "submit_issue_draft", input: { remarkId: "r1", title: "Total" } },
    { name: "submit_issue_draft", input: { remarkId: "r2", title: "Seen: The label is cut off" } },
  ]);
  expect(model.asked).toHaveLength(4);
});

test("CHO-1.d: a model that refuses the key is not ready, and the reason is said", async () => {
  model.failsWith = 401;
  const health = await open().start({ instructions: "Rules", tools });
  expect(health.ready).toBe(false);
  expect(health.says).toMatch(/key/i);
});
