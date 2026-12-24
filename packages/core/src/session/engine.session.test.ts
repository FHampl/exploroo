/** Hello, start, stop and the one state: what a surface is told, and what the hub refuses to take in. */
import type { Step } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { SCRIPTS } from "./testing/fake-ai.js";
import { Disk, Rig, SETTINGS, SHOP } from "./testing/rig.js";

const OTHER = "https://bank.test";

const step = (origin: string, name: string): Step => ({
  at: 1,
  kind: "click",
  place: { origin, address: `${origin}/page`, title: "Page" },
  target: { role: "button", name },
});

test("[SPD-4.a] hello is answered with the state at once, and the overview comes from the settings", async () => {
  const disk = new Disk();
  disk.settings = {
    ...SETTINGS,
    sites: [{ origin: SHOP, readValues: true }, { origin: OTHER }],
    privacy: { mask: ["Jane Roe"] },
    issue: { priority: { bug: "high", improvement: "low", question: "low" } },
  };
  const rig = new Rig(disk);
  await rig.hello();
  const { state, steps, drafting, waiting, overview } = rig.state;
  expect({ state, steps, drafting, waiting }).toEqual({ state: "off", steps: 0, drafting: 0, waiting: 0 });
  expect(overview).toMatchObject({
    sites: [SHOP, OTHER],
    readValues: [SHOP],
    mask: ["Jane Roe"],
    ai: { id: "robot", label: "Robot", health: { ready: true } },
    destination: { id: "tracker", label: "Tracker", approval: "enforced" },
    priority: { bug: "high", improvement: "low", question: "low" },
    labels: { bug: [], improvement: [], question: [] },
    settingsFile: "/home/you/.exploroo/settings.json",
  });
  expect(overview.ai.options.map(({ id }) => id)).toContain("second");
  // The command that starts an agent and the server of a connector are nobody's business in a panel.
  expect(JSON.stringify(overview)).not.toMatch(/tracker-mcp|"command"/);
  expect(rig.broken).toEqual([]);
});

test("[SEC-1.a] a session does not start on a site that is not allowed, and the reply says what to do", async () => {
  const rig = new Rig();
  await rig.hello();
  await rig.start(OTHER);
  expect(rig.state.state).toBe("off");
  expect(rig.engine.isOn).toBe(false);
  expect(rig.said).toContain("may not see https://bank.test");
  expect(rig.ai.started).toEqual([]);
});

test("[SEC-1.b] steps from a site the session does not cover are dropped, with the errors beside them", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.receive({ type: "journey", steps: [step(SHOP, "Save")], trouble: [] });
  const foreign = { at: 2, kind: "console", message: "secret of the bank" } as const;
  await rig.receive({
    type: "journey",
    steps: [step(SHOP, "Pay"), step(OTHER, "Transfer")],
    trouble: [foreign],
  });
  await rig.time.advance(1000);
  expect(rig.state.steps).toBe(1);
  rig.ai.script = SCRIPTS.says("Noted.");
  await rig.type("what did I do?");
  expect(rig.ai.prompts[0]?.card).toContain("Save");
  expect(rig.ai.prompts[0]?.card).not.toMatch(/Transfer|secret of the bank/);
});

test("[SEC-1.a] no step is taken while the session is off", async () => {
  const rig = new Rig();
  await rig.hello();
  await rig.receive({ type: "journey", steps: [step(SHOP, "Save")], trouble: [] });
  await rig.start();
  expect(rig.state.steps).toBe(0);
});

test("[CHO-3.a] going from one allowed site to another continues the session and its path", async () => {
  const disk = new Disk();
  disk.settings = { ...SETTINGS, sites: [{ origin: SHOP }, { origin: OTHER }] };
  const rig = new Rig(disk);
  await rig.on();
  await rig.receive({ type: "journey", steps: [step(SHOP, "Save"), step(OTHER, "Transfer")], trouble: [] });
  await rig.time.advance(1000);
  expect(rig.state).toMatchObject({ state: "on", steps: 2, overview: { origin: OTHER } });
  await rig.start(OTHER);
  expect(rig.state).toMatchObject({ state: "on", steps: 2 });
  expect(rig.ai.started).toHaveLength(1);
});

test("[SPD-2.b] the AI starts with the session, before the first remark", async () => {
  const rig = new Rig();
  await rig.on();
  expect(rig.ai.started.map(({ label }) => label)).toEqual(["Robot"]);
  expect(rig.ai.started[0]?.instructions).toContain("Exploroo");
  expect(rig.ai.prompts).toEqual([]);
});

test("[SPD-4.a] the state follows what happens: on, listening, thinking, waiting for you, off", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.hangs();
  await rig.on();
  expect(rig.state.state).toBe("on");
  const id = await rig.begin("voice");
  expect(rig.state.state).toBe("listening");
  rig.speech.understand("the total is wrong");
  await rig.receive({ type: "remark", id, phase: "end", at: 5 });
  expect(rig.state).toMatchObject({ state: "thinking", drafting: 1 });
  await rig.receive({ type: "session", action: "stop" });
  expect(rig.state).toMatchObject({ state: "off", drafting: 0 });
});

test("[SPD-4.a] steps alone never flood the surface, and the last count still arrives", async () => {
  const rig = new Rig();
  await rig.on();
  const before = rig.of("state").length;
  for (let count = 0; count < 60; count++) {
    rig.engine.receive({ type: "journey", steps: [step(SHOP, `Button ${count}`)], trouble: [] });
  }
  await rig.time.advance(2000);
  expect(rig.of("state").length - before).toBeLessThanOrEqual(3);
  expect(rig.state.steps).toBe(60);
});

test("[SPD-3.c] stopping keeps a remark that is not drafted yet, stops the AI and empties the memory", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.hangs("Let me see");
  await rig.on();
  await rig.receive({ type: "journey", steps: [step(SHOP, "Save")], trouble: [] });
  const id = await rig.type("the total is wrong");
  const before = rig.sent.length;
  await rig.receive({ type: "session", action: "stop" });
  expect(rig.state).toMatchObject({ state: "off", steps: 0, drafting: 0 });
  expect(rig.ai.stops).toBe(1);
  expect(rig.disk.remarks.disk.has(id)).toBe(true);
  const offer = rig.of("reply").at(-1);
  expect(offer).toMatchObject({ remarkId: id, problem: true });
  expect(offer?.text).toContain("It is kept");
  // The offer comes after "off", because a panel empties its conversation when it hears that.
  const after = rig.sent.slice(before).map((message) => (message.type === "state" ? message.state : message));
  expect(after.indexOf("off")).toBeGreaterThanOrEqual(0);
  expect(after.indexOf("off")).toBeLessThan(after.lastIndexOf(offer ?? "off"));
  // What the AI had begun to say belongs to a session that is over.
  expect(rig.replies("exploroo").some(({ text }) => text.includes("Let me see"))).toBe(false);
});

test("[CHO-1.d] a remark kept by a stop is drafted when the next session starts", async () => {
  const rig = new Rig();
  rig.ai.next = [SCRIPTS.hangs()];
  await rig.on();
  const id = await rig.type("the total is wrong");
  await rig.receive({ type: "session", action: "stop" });
  await rig.start();
  expect(rig.desk.map((draft) => draft.remarkIds)).toEqual([[id]]);
  expect(rig.disk.remarks.disk.size).toBe(0);
  expect(rig.ai.prompts).toHaveLength(2);
});

test("[SPD-3.c] a surface that connects in the middle of a session is told everything again", async () => {
  const rig = new Rig();
  rig.ai.next = [SCRIPTS.drafts(), SCRIPTS.asks("Which total do you mean?")];
  await rig.on();
  await rig.type("the total is wrong");
  await rig.type("and this one too");
  const before = rig.sent.length;
  await rig.hello();
  const again = rig.sent.slice(before);
  expect(again[0]).toMatchObject({ type: "state", state: "waiting", waiting: 1 });
  expect(again.filter(({ type }) => type === "draft")).toHaveLength(1);
  expect(again.filter(({ type }) => type === "ask")).toMatchObject([{ title: "Which total do you mean?" }]);
  const words = again.flatMap((message) => (message.type === "reply" ? [message.text] : []));
  expect(words).toEqual(expect.arrayContaining(["the total is wrong", "and this one too", "Drafted it."]));
  expect(rig.engine.isOn).toBe(true);
  expect(rig.ai.started).toHaveLength(1);
});

test("[SEC-1.a] taking the session's site out of the settings stops the session", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.decide({ action: "change", changes: [{ path: ["sites"], value: [] }] });
  expect(rig.state.state).toBe("off");
  expect(rig.said).toContain("no longer in your settings");
});

test("[SEC-6.a] a message that does not fit the protocol is refused, and the next one works", async () => {
  const rig = new Rig();
  await rig.on();
  const broken = [null, 7, "start", {}, { type: "session", action: "explode" }, { type: "decision" }];
  for (const message of broken) rig.engine.receive(message);
  rig.engine.receive({
    type: "decision",
    action: "approve",
    drafts: [{ id: "x", fingerprint: "y" }],
    more: 1,
  });
  expect(rig.log.events.filter((event) => event === "surface.refused")).toHaveLength(7);
  await rig.type("still here?");
  expect(rig.desk).toHaveLength(1);
  expect(rig.log.problems).toEqual([]);
});

test("[SPD-3.d] close stops the session and the AI, and takes nothing after it", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.engine.close();
  expect(rig.engine.isOn).toBe(false);
  expect(rig.ai.stops).toBe(1);
  const before = rig.sent.length;
  await rig.start();
  expect(rig.sent.length).toBe(before);
});
