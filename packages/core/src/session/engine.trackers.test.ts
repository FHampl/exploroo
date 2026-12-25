/** Adding a tracker by picking a connector of the agent: what is read, what is told, and that only a click saves. */
import { expect, test } from "vitest";
import type { IssueTool } from "./ports.js";
import { Rig } from "./testing/rig.js";

const from = { name: "our-tracker", folder: "/git/orders" };
const text = { type: "string" };
const tool = (required: string[], more = {}): IssueTool => ({
  tool: "create_issue",
  inputSchema: { required, properties: { title: text, description: text, ...more } },
});

async function told(change: (rig: Rig) => void) {
  const rig = new Rig();
  change(rig);
  // Without a session: settings are open to a person at any time.
  await rig.hello();
  await rig.decide({ action: "find-trackers" });
  await rig.decide({ action: "read-tracker", from });
  return rig;
}

test("[CHO-2.e] it lists the connectors, reads the picked one and proposes its fields", async () => {
  const found = [{ ...from, signedOut: false }];
  const rig = await told(({ connectors }) => {
    connectors.found = { ok: true, value: found };
    connectors.look = async () => ({ ok: true, value: tool(["title"]) });
  });
  const fields = { title: { text: "{title}" }, description: { text: "Kind: {kind}\n\n{body}" } };
  const proposal = { from, tool: "create_issue", fields, asks: [], learned: [] };
  expect(rig.of("trackers")).toEqual([
    { type: "trackers", busy: "finding" },
    { type: "trackers", found },
    { type: "trackers", found, busy: "reading", picked: from },
    { type: "trackers", found, busy: "learning", picked: from, proposal },
    { type: "trackers", found, picked: from, proposal },
  ]);
  expect(rig.connectors.looked).toEqual([from]);
  expect(rig.broken).toEqual([]);
});

test("[CHO-2.f] reading saves nothing, and names what only the person knows", async () => {
  const rig = await told(({ connectors }) => {
    connectors.look = async () => ({ ok: true, value: tool(["title", "projectKey"], { projectKey: text }) });
  });
  expect(rig.of("trackers").at(-1)?.proposal?.asks).toMatchObject([{ field: "projectKey" }]);
  expect(rig.disk.settings).toEqual(new Rig().disk.settings);
  expect(rig.couriers.calls).toEqual([]);
});

test("[CHO-2.f] each thing it asks for says where to find it: in the AI's words, or else in the tool's", async () => {
  const more = {
    siteId: { ...text, description: "The id of the site." },
    projectKey: { ...text, description: "Key." },
    team: text,
  };
  const help = { projectKey: ` ${"In front of every issue number. ".repeat(30)}`, title: "Not asked for." };
  const rig = await told(({ connectors }) => {
    connectors.look = async () => ({
      ok: true,
      value: { ...tool(["title", "siteId", "projectKey", "team"], more), help },
    });
  });
  const asks = rig.of("trackers").at(-1)?.proposal?.asks ?? [];
  const shown = Object.fromEntries(asks.map(({ field, help }) => [field, help]));
  expect(shown.team).toBe("");
  expect(shown.siteId).toBe("The id of the site.");
  expect(shown.projectKey).toMatch(/^In front of every issue number\./);
  expect(shown.projectKey).toHaveLength(400);
  expect(rig.broken).toEqual([]);
});

test("[CHO-2.h] how the person already logs issues fills the fields, and only their yes saves it", async () => {
  const rig = await told(({ connectors }) => {
    connectors.look = async () => ({ ok: true, value: tool(["title", "projectKey"], { projectKey: text }) });
    connectors.learn = async () => ({
      ok: true,
      value: {
        known: [
          {
            field: "projectKey",
            name: "Project",
            from: "notes of orders",
            value: { value: "ORD", words: "Orders" },
          },
        ],
        open: [],
      },
    });
  });
  const [, before, after] = rig.of("trackers").slice(-3);
  expect(before).toMatchObject({
    busy: "learning",
    proposal: { asks: [{ field: "projectKey" }], learned: [] },
  });
  expect(after?.busy).toBeUndefined();
  expect(after?.proposal).toMatchObject({
    asks: [],
    fields: { projectKey: { text: "ORD" } },
    learned: [{ at: "projectKey", name: "Project", says: "Orders", from: "notes of orders" }],
  });
  expect(rig.disk.settings).toEqual(new Rig().disk.settings);
  expect(rig.broken).toEqual([]);
});

test("[CHO-2.h] an AI that cannot say how is no problem, and one that never ends is given up", async () => {
  const rig = await told(({ connectors }) => {
    connectors.look = async () => ({ ok: true, value: tool(["title"]) });
    connectors.learn = () => new Promise(() => undefined);
  });
  expect(rig.of("trackers").at(-1)?.busy).toBe("learning");
  await rig.time.advance(90_000);
  expect(rig.connectors.signals.at(-1)?.aborted).toBe(true);
  const last = rig.of("trackers").at(-1);
  expect(last?.busy).toBeUndefined();
  expect(last?.problem).toBeUndefined();
  expect(last?.proposal?.tool).toBe("create_issue");
});

test("[CHO-2.e] a problem is told with what to do, and a tool without a text field is none", async () => {
  const signedOut = await told(({ connectors }) => {
    connectors.look = async () => ({ ok: false, problem: "It did not answer.", fix: "Sign in." });
  });
  expect(signedOut.of("trackers").at(-1)?.problem).toBe("It did not answer. Sign in.");
  const useless = await told(({ connectors }) => {
    connectors.look = async () => ({ ok: true, value: { tool: "ping", inputSchema: {} } });
  });
  const last = useless.of("trackers").at(-1);
  expect(last?.proposal).toBeUndefined();
  expect(last?.problem).toContain("no fields for a title and a text");
});

test("[CHO-2.e] a slow look gives way to the next pick, and one that never ends is given up", async () => {
  const rig = await told(({ connectors }) => {
    connectors.look = () => new Promise(() => undefined);
  });
  const other = { name: "other" };
  await rig.decide({ action: "read-tracker", from: other });
  expect(rig.connectors.signals.map(({ aborted }) => aborted)).toEqual([true, false]);
  await rig.time.advance(90_000);
  expect(rig.connectors.signals[1]?.aborted).toBe(true);
  expect(rig.of("trackers").at(-1)).toMatchObject({
    picked: other,
    problem: expect.stringContaining("Nothing was changed"),
  });
});
