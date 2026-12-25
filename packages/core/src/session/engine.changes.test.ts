/** Settings changed by the AI or the person, plug-ins the AI wrote, and the one download a person can ask for. */
import { expect, test } from "vitest";
import { acting, SCRIPTS, type Script } from "./testing/fake-ai.js";
import { Rig } from "./testing/rig.js";

const proposes = (changes: { path: string[]; value: unknown }[], why = "You asked for it."): Script =>
  async function* propose({ tools }) {
    const answer = await tools.call("propose_settings_change", { why, changes });
    yield { type: "text", text: answer.ok ? "Done." : answer.text };
  };

const LOW = [{ path: ["issue", "priority", "improvement"], value: "low" }];
const CODE = "export function send(draft) { return draft.title; }";
const plugin = { id: "csv-export", label: "CSV export", why: "You asked for a CSV.", code: CODE };

test("[CUS-2.a] a free change applies at once, is shown, is written to the file and can be undone", async () => {
  const rig = new Rig();
  rig.ai.next = [proposes(LOW)];
  await rig.on();
  const id = await rig.type("from now on, file improvements as low priority");
  expect(rig.book.current.issue.priority.improvement).toBe("low");
  expect(rig.disk.settings).toMatchObject({ issue: { priority: { improvement: "low" } } });
  expect(rig.state.overview.priority.improvement).toBe("low");
  expect(rig.asks).toEqual([]);
  const shown = rig.replies("exploroo").find((reply) => reply.undo);
  expect(shown).toMatchObject({
    remarkId: id,
    text: 'Changed: issue › priority › improvement is now "low".',
  });
  const changeId = shown?.undo?.changeId ?? "";
  await rig.decide({ action: "undo", changeId });
  expect(rig.book.current.issue.priority.improvement).toBe("normal");
  expect(rig.disk.settings).not.toHaveProperty("issue.priority.improvement");
  const after = rig.replies("exploroo").find((reply) => reply.id === changeId);
  expect(after?.text).toContain("Taken back");
  expect(after?.undo).toBeUndefined();
});

test("[CUS-2.b] a guarded change shows before and after and applies only after the person's yes", async () => {
  const rig = new Rig();
  rig.ai.next = [proposes([{ path: ["destination"], value: "notes" }])];
  await rig.on();
  await rig.type("send them to my notes file from now on");
  expect(rig.book.current.destination).toBe("tracker");
  expect(rig.asks).toMatchObject([
    {
      kind: "change",
      why: "You asked for it.",
      changes: [{ path: ["destination"], value: "notes", before: "tracker" }],
    },
  ]);
  expect(rig.state.state).toBe("waiting");
  expect(rig.ai.answers[0]?.text).toContain("Nothing has changed yet");
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: true });
  expect(rig.book.current.destination).toBe("notes");
  expect(rig.disk.settings).toMatchObject({ destination: "notes" });
  expect(rig.asks).toEqual([]);
  expect(rig.replies("exploroo").some((reply) => reply.undo)).toBe(true);
});

test("[CUS-2.b] a guarded change that the person declines changes nothing", async () => {
  const rig = new Rig();
  rig.ai.next = [proposes([{ path: ["sites"], value: [{ origin: "https://bank.test" }] }])];
  await rig.on();
  await rig.type("add the bank");
  const askId = rig.asks[0]?.id ?? "";
  await rig.decide({ action: "answer", askId, allow: false });
  expect(rig.asks).toEqual([]);
  expect(rig.book.current.sites).toEqual([{ origin: "https://shop.test", readValues: false }]);
  // The same card cannot be answered a second time.
  await rig.decide({ action: "answer", askId, allow: true });
  expect(rig.book.current.sites).toHaveLength(1);
});

test("[CUS-2.a] a change that cannot be written to the file is taken back, and the AI is told", async () => {
  const rig = new Rig();
  rig.saveFails = true;
  rig.ai.next = [proposes(LOW)];
  await rig.on();
  await rig.type("from now on, file improvements as low priority");
  expect(rig.book.current.issue.priority.improvement).toBe("normal");
  expect(rig.ai.answers[0]).toMatchObject({ ok: false });
  expect(rig.said).toContain("could not be saved to your settings file");
  expect(rig.replies("exploroo").some((reply) => reply.undo)).toBe(false);
});

test("[CUS-4.a] a change the settings cannot hold is refused, and the AI is told why", async () => {
  const rig = new Rig();
  rig.ai.next = [proposes([{ path: ["issue", "priority", "improvement"], value: "whenever" }])];
  await rig.on();
  await rig.type("file improvements whenever");
  expect(rig.ai.answers[0]).toMatchObject({ ok: false });
  expect(rig.book.current.issue.priority.improvement).toBe("normal");
  expect(rig.asks).toEqual([]);
});

test("[CUS-2.a] the person's own change in the panel applies at once and offers an undo", async () => {
  const rig = new Rig();
  await rig.hello();
  await rig.decide({ action: "change", changes: [{ path: ["destination"], value: "notes" }] });
  expect(rig.state.overview.destination).toMatchObject({ id: "notes", label: "Notes" });
  expect(rig.replies("exploroo").at(-1)?.undo?.what).toBe('destination is now "notes"');
  await rig.decide({ action: "change", changes: [{ path: ["destination"], value: 7 }] });
  expect(rig.state.overview.destination.id).toBe("notes");
  expect(rig.replies("exploroo").at(-1)?.undo).toBeUndefined();
});

test("[CUS-2.b] a standing wish waits for the person's OK, and reaches the AI with the next remark, not in the middle of this one", async () => {
  const rig = new Rig();
  rig.ai.next = [proposes([{ path: ["issue", "habits"], value: ["Always name the browser."] }])];
  await rig.on();
  await rig.type("always name the browser");
  expect(rig.ai.started).toHaveLength(1);
  expect(rig.book.current.issue.habits).toEqual([]);
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: true });
  expect(rig.ai.started).toHaveLength(1);
  await rig.type("the total is wrong");
  expect(rig.ai.started).toHaveLength(2);
  expect(rig.ai.started[1]?.instructions).toContain("Always name the browser.");
  expect(rig.desk).toHaveLength(1);
});

test("[CUS-3.a] a plug-in the AI wrote is held and shown with its code and grants. Nothing runs before a yes", async () => {
  const rig = new Rig();
  const input = { ...plugin, receives: ["draft"], tools: ["export_csv"] };
  rig.ai.next = [
    async function* write({ tools }) {
      const answer = await tools.call("propose_plugin", input);
      yield { type: "text", text: answer.text };
    },
  ];
  await rig.on();
  await rig.type("write me a CSV export");
  expect(rig.plugins.held.get("csv-export")).toBe(CODE);
  expect(rig.plugins.installed).toEqual([]);
  expect(rig.book.current.plugins).toEqual({});
  expect(rig.asks).toMatchObject([
    { kind: "plugin", code: CODE, receives: ["draft"], tools: ["export_csv"] },
  ]);
  expect(rig.asks[0]).toHaveProperty("warning", expect.stringContaining("a program with your rights"));
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: true });
  expect(rig.plugins.installed).toEqual(["csv-export"]);
  expect(rig.book.current.plugins["csv-export"]).toMatchObject({
    label: "CSV export",
    fingerprint: `code:${CODE.length}`,
    receives: ["draft"],
    tools: ["export_csv"],
  });
  // The person reads what happened in words, never the entry that went into the file.
  const told = rig.replies("exploroo").at(-1);
  expect(told).toMatchObject({
    text: "The plug-in CSV export is installed.",
    undo: { what: "the plug-in CSV export" },
  });
  await rig.decide({ action: "undo", changeId: told?.undo?.changeId ?? "" });
  expect(rig.said).toBe("Taken back: the plug-in CSV export.");
  expect(rig.book.current.plugins).toEqual({});
});

test("[CUS-2.a] a change of a whole group of fields is named, and its content is not written into the reply", async () => {
  const rig = new Rig();
  await rig.hello();
  const team = { kind: "file", label: "Team notes", path: "team/issues.md" };
  await rig.decide({ action: "change", changes: [{ path: ["destinations", "team"], value: team }] });
  expect(rig.replies("exploroo").at(-1)).toMatchObject({
    text: "Changed: destinations › team is added.",
    undo: { what: "destinations › team is added" },
  });
  const both = [
    { path: ["destinations", "team"], value: { ...team, label: "The team" } },
    { path: ["issue", "labels", "bug"], value: ["ui", "checkout"] },
    { path: ["issue", "labels", "question"], value: [] },
  ];
  await rig.decide({ action: "change", changes: both });
  expect(rig.said).toBe(
    "Changed: destinations › team is changed, issue › labels › bug is now ui, checkout, issue › labels › question is now empty.",
  );
  const read = rig.replies("exploroo").flatMap(({ text, undo }) => [text, undo?.what ?? ""]);
  expect(read.join(" ")).not.toMatch(/[{}]|issues\.md/);
});

test("[CUS-3.a] a plug-in the person declines is thrown away, and one left unanswered goes with the session", async () => {
  const rig = new Rig();
  const write = acting(({ tools }) => tools.call("propose_plugin", plugin));
  rig.ai.next = [write, write];
  await rig.on();
  await rig.type("write me a CSV export");
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: false });
  expect(rig.plugins.discarded).toEqual(["csv-export"]);
  expect(rig.book.current.plugins).toEqual({});
  await rig.type("write it again");
  expect(rig.asks).toHaveLength(1);
  await rig.receive({ type: "session", action: "stop" });
  expect(rig.asks).toEqual([]);
  expect(rig.plugins.discarded).toEqual(["csv-export", "csv-export"]);
  expect(rig.plugins.installed).toEqual([]);
});

test("[TLK-3.a] the voice download starts on the person's click, shows its progress, and a second click does nothing", async () => {
  const rig = new Rig();
  rig.health.voiceHealth = { ready: false, says: "The voice pack is not here yet.", fix: "Download it." };
  await rig.hello();
  expect(rig.state.overview.voice).toMatchObject({ health: { ready: false } });
  expect(rig.health.installs).toBe(0);
  const before = rig.of("state").length;
  await rig.decide({ action: "install-voice" });
  expect(rig.state.overview.voice.installing).toBe(0);
  await rig.decide({ action: "install-voice" });
  expect(rig.health.installs).toBe(1);
  // Every click is answered with a state, because the panel waits for one.
  expect(rig.of("state").length).toBeGreaterThanOrEqual(before + 2);
  rig.health.progress?.(0.5);
  rig.health.progress?.(0.505);
  expect(rig.state.overview.voice.installing).toBe(0.5);
  rig.health.voiceHealth = { ready: true, says: "Ready." };
  rig.health.finishInstall?.({ ok: true, value: undefined });
  await rig.time.advance(0);
  expect(rig.state.overview.voice).toEqual({ language: "en", health: { ready: true, says: "Ready." } });
});

test("[TLK-3.a] a voice download that fails says so plainly and can be started again", async () => {
  const rig = new Rig();
  await rig.hello();
  await rig.decide({ action: "install-voice" });
  rig.health.finishInstall?.({ ok: false, problem: "The download broke off." });
  await rig.time.advance(0);
  expect(rig.said).toBe(
    "The voice pack was not installed. The download broke off. You can type your remarks.",
  );
  expect(rig.state.overview.voice.installing).toBeUndefined();
  await rig.decide({ action: "install-voice" });
  expect(rig.health.installs).toBe(2);
});

test("[CHO-1.d] an AI that is asked to change the AI needs the person's yes like anyone else", async () => {
  const rig = new Rig();
  rig.ai.next = [proposes([{ path: ["ai"], value: "second" }]), SCRIPTS.drafts()];
  await rig.on();
  await rig.type("use the second AI");
  expect(rig.book.current.ai).toBe("robot");
  expect(rig.asks).toHaveLength(1);
});
