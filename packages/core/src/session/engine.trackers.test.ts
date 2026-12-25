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
  expect(rig.of("trackers")).toEqual([
    { type: "trackers", busy: "finding" },
    { type: "trackers", found },
    { type: "trackers", found, busy: "reading", picked: from },
    {
      type: "trackers",
      found,
      picked: from,
      proposal: { from, tool: "create_issue", fields, missing: [], help: {} },
    },
  ]);
  expect(rig.connectors.looked).toEqual([from]);
  expect(rig.broken).toEqual([]);
});

test("[CHO-2.f] reading saves nothing, and names what only the person knows", async () => {
  const rig = await told(({ connectors }) => {
    connectors.look = async () => ({ ok: true, value: tool(["title", "projectKey"], { projectKey: text }) });
  });
  expect(rig.of("trackers").at(-1)?.proposal?.missing).toEqual(["projectKey"]);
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
  const shown = rig.of("trackers").at(-1)?.proposal?.help ?? {};
  expect(Object.keys(shown)).toEqual(["siteId", "projectKey"]);
  expect(shown.siteId).toBe("The id of the site.");
  expect(shown.projectKey).toMatch(/^In front of every issue number\./);
  expect(shown.projectKey).toHaveLength(400);
  expect(rig.broken).toEqual([]);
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
