/** A site is added, changed and removed by its origin, as the worker and the panel ask for it. */
import { expect, test } from "vitest";
import { acting } from "./testing/fake-ai.js";
import { Disk, Rig, SETTINGS, SHOP } from "./testing/rig.js";
import { settle } from "./testing/time.js";

const BANK = "https://bank.test";

function diskWith(sites: { origin: string; readValues?: boolean }[]): Disk {
  const disk = new Disk();
  disk.settings = { ...SETTINGS, sites };
  return disk;
}

const add = (origin: string) => ({
  action: "change" as const,
  changes: [{ path: ["sites", origin], value: { origin } }],
});

test("[SEC-1.a] the page's site, added by its origin right before the start, lets the session start", async () => {
  const rig = new Rig(diskWith([{ origin: BANK, readValues: true }]));
  await rig.hello();
  const view = { width: 1200, height: 800, scale: 1 };
  rig.engine.receive({ type: "decision", ...add(SHOP) });
  rig.engine.receive({ type: "session", action: "start", place: rig.place(SHOP), view });
  await settle();
  expect(rig.engine.isOn).toBe(true);
  expect(rig.state.overview).toMatchObject({ sites: [BANK, SHOP], readValues: [BANK] });
  expect(rig.replies("exploroo").at(-1)).toMatchObject({
    text: `Changed: sites › ${SHOP} is added.`,
    undo: { what: `sites › ${SHOP} is added` },
  });
  expect(rig.disk.settings.sites).toEqual([{ origin: BANK, readValues: true }, { origin: SHOP }]);
  // The undo takes that site out, and a session on it ends with it.
  await rig.decide({ action: "undo", changeId: rig.replies("exploroo").at(-1)?.undo?.changeId ?? "" });
  expect(rig.engine.isOn).toBe(false);
  expect(rig.state.overview.sites).toEqual([BANK]);
});

test("[SEC-1.a] a site that is there already is no change: nothing is said, nothing is written, and it reads what it read", async () => {
  const disk = diskWith([{ origin: SHOP, readValues: true }]);
  const rig = new Rig(disk);
  await rig.hello();
  const file = disk.settings;
  const states = rig.of("state").length;
  await rig.decide(add(SHOP));
  expect(rig.of("reply")).toEqual([]);
  expect(disk.settings).toBe(file);
  expect(rig.state.overview).toMatchObject({ sites: [SHOP], readValues: [SHOP] });
  // The surface that asked still gets an answer: the state as it is.
  expect(rig.of("state")).toHaveLength(states + 1);
  await rig.start();
  expect(rig.engine.isOn).toBe(true);
});

test("[CUS-2.b] the AI gets a card for a new site by its origin, and plain words for one that is there", async () => {
  const rig = new Rig(diskWith([{ origin: SHOP }]));
  const proposes = (origin: string) =>
    acting(({ tools }) =>
      tools.call("propose_settings_change", { why: "You test there too.", changes: add(origin).changes }),
    );
  rig.ai.next = [proposes(SHOP), proposes(BANK)];
  await rig.on();
  await rig.type("add the shop");
  expect(rig.ai.answers[0]).toEqual({ ok: true, text: "This is already so. Nothing was changed." });
  expect(rig.asks).toEqual([]);
  await rig.type("add the bank too");
  expect(rig.asks).toMatchObject([{ kind: "change", changes: [{ path: ["sites", BANK], before: null }] }]);
  expect(rig.state.overview.sites).toEqual([SHOP]);
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: true });
  expect(rig.state.overview.sites).toEqual([SHOP, BANK]);
  const off = [{ path: ["sites", SHOP, "readValues"], value: true }];
  await rig.decide({ action: "change", changes: off });
  expect(rig.state.overview.readValues).toEqual([SHOP]);
  await rig.decide({ action: "change", changes: [{ path: ["sites", BANK], value: null }] });
  expect(rig.state.overview.sites).toEqual([SHOP]);
});
