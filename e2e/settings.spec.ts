/** Settings changed by asking, by hand and in the file, plug-ins, and another AI in the middle of a session. */
import { writeFile } from "node:fs/promises";
import { ARTIFACTS } from "./kit/build.js";
import type { Home, Json } from "./kit/home.js";
import { expect, test } from "./kit/test.js";

test("[CUS-2.a] a wish is applied at once, shown, and taken back", async ({ desk }) => {
  const { home } = desk;
  const change = [{ path: ["issue", "priority", "improvement"], value: "low" }];
  await home.play([
    { when: "from now on", moves: [{ change }, { say: "Improvements are low priority now." }] },
  ]);
  const tester = await desk.start();
  await tester.say("From now on, file improvements as low priority");
  const undo = tester.panel.getByRole("button", { name: /^Undo/ });
  await expect(undo).toBeVisible();
  await expect
    .poll(async () => (await home.settings()).issue)
    .toMatchObject({ priority: { improvement: "low" } });
  await undo.click();
  await expect.poll(async () => JSON.stringify((await home.settings()).issue ?? {})).not.toContain('"low"');
});

test("[SEC-1.c] a site added by its address in the settings is part of the session at once", async ({
  desk,
}) => {
  const { home, demo } = desk;
  const tester = await desk.start();
  const { panel } = tester;
  await tester.app.goto(`${demo.billing}/`);
  await expect(panel.getByText("This site is not part of the session")).toBeVisible();
  await tester.button("Settings").click();
  await panel.getByText("Sites", { exact: true }).click();
  await panel.locator("input[name=site]").fill(`${demo.billing}/invoices?id=7`);
  await panel.screenshot({ path: `${ARTIFACTS}/add-site.png` });
  await panel.keyboard.press("Enter");
  await expect(panel.getByRole("button", { name: `Remove ${demo.billing}` })).toBeVisible();
  expect((await home.settings()).sites).toEqual([{ origin: demo.shop }, { origin: demo.billing }]);
  await panel.screenshot({ path: `${ARTIFACTS}/added-site.png` });
  await tester.button("Back").click();
  await expect(panel.getByText("This site is not part of the session")).toHaveCount(0);
  await tester.say("The invoice has no date");
  await expect(tester.card("Seen: The invoice has no date")).toContainText("billing.test");
});

const SWITCH_OFF = [{ path: ["destinations", "markdown", "approval"], value: false }];
const GUARDED = { when: "stop asking", moves: [{ change: SWITCH_OFF }, { say: "Please confirm." }] };

test("[CUS-2.b][SEC-7.a] a guarded change shows before and after, and waits for a click in the panel", async ({
  desk,
}) => {
  const { home } = desk;
  await home.play([GUARDED]);
  const before = await home.settings();
  const tester = await desk.start();
  await tester.say("Stop asking me");
  const card = tester.panel.getByRole("article", { name: "Change this setting?" });
  await expect(card.getByText("Before")).toBeVisible();
  await expect(card.getByText("After")).toBeVisible();
  expect(await home.settings()).toEqual(before);
  await card.getByRole("button", { name: "Decline" }).click();
  await expect(card).toHaveCount(0);
  expect(await home.settings()).toEqual(before);
  await tester.say("Stop asking me, really");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect.poll(async () => JSON.stringify(await home.settings())).toContain('"approval":false');
});

test("[CHO-1.c] another AI is chosen during a session, and no draft is lost", async ({ desk }) => {
  const tester = await desk.start();
  await tester.say("Before the switch");
  await expect(tester.card("Seen: Before the switch")).toBeVisible();
  await tester.button("Settings").click();
  await tester.panel.getByText("AI", { exact: true }).click();
  await tester.button("Use Second robot").click();
  await expect.poll(async () => (await desk.home.settings()).ai).toBe("second");
  await tester.button("Back").click();
  await expect(tester.card("Seen: Before the switch")).toBeVisible();
  await tester.newRemark("After the switch");
  await expect.poll(() => desk.home.noted("started").length).toBe(2);
});

test("[CUS-1.a] a broken file is named with its place, and the last good settings stay", async ({ desk }) => {
  const { home } = desk;
  const tester = await desk.start();
  await tester.say("Before");
  await expect(tester.card("Seen: Before")).toBeVisible();
  await writeFile(
    home.settingsFile,
    JSON.stringify({ ...(await home.settings()), storage: { capMegabytes: "many" } }),
  );
  const { code, output } = await home.command("doctor");
  expect(code).not.toBe(0);
  expect(output).toMatch(/storage.*capMegabytes/);
  await tester.newRemark("After");
});

const PLUGIN = `
import { createInterface } from "node:readline";
const answer = (id, result) => console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize") answer(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "p", version: "1" } });
  if (method === "tools/list") answer(id, { tools: [{ name: "note", inputSchema: { type: "object" } }] });
  if (method === "tools/call") answer(id, { content: [{ type: "text", text: "ok" }] });
});
`;

test("[CUS-3.a] a plug-in is held with its code and grants until it is approved", async ({ desk }) => {
  const { home } = desk;
  const plugin = {
    id: "notes",
    label: "Team notes",
    why: "You asked.",
    code: PLUGIN,
    receives: ["draft"],
    tools: ["note"],
  };
  await home.play([{ when: "plug-in", moves: [{ plugin }, { say: "Have a look at the code." }] }]);
  const tester = await desk.start();
  await tester.say("Write a plug-in for the team notes");
  const card = tester.panel.getByRole("article", { name: /Install the plug-in/ });
  await expect(card.getByText("createInterface").first()).toBeVisible();
  await expect(card.getByText("A plug-in is a program with your rights.")).toBeVisible();
  expect((await home.settings()).plugins).toBeUndefined();
  expect((await home.processes()).some(({ line }) => line.includes("notes"))).toBe(false);
  await tester.button("Approve and install").click();
  await expect(tester.panel.getByText("The plug-in Team notes is installed.").first()).toBeAttached();
  expect((await home.settings()).plugins).toMatchObject({ notes: { tools: ["note"], receives: ["draft"] } });
});

test("[CUS-3.a][CUS-3.b] an approved issue goes to an installed plug-in, with only what it was granted", async ({
  desk,
}) => {
  const { home } = desk;
  const plugin = {
    id: "notes",
    label: "Team notes",
    why: "You asked.",
    // It tells what it got, so the panel shows it.
    code: PLUGIN.replace(
      'text: "ok"',
      'text: "https://notes.test/" + Object.keys(params.arguments).join("+")',
    ),
    receives: ["draft"],
    tools: ["note"],
    runs: { issue: "note" },
  };
  const change = [{ path: ["destination"], value: "notes" }];
  await home.play([
    { when: "plug-in", moves: [{ plugin }, { say: "Have a look at the code." }] },
    { when: "send issues", moves: [{ change }, { say: "Issues go to the notes." }] },
  ]);
  const tester = await desk.start();
  await tester.say("Write a plug-in for the team notes");
  await tester.button("Approve and install").click();
  await expect
    .poll(async () => (await home.settings()).destinations)
    .toMatchObject({ notes: { tool: "note" } });
  await tester.say("Please send issues there");
  const guarded = tester.panel.getByRole("article", { name: "Change this setting?" });
  await guarded.getByRole("button", { name: "Approve" }).click();
  await expect.poll(async () => (await home.settings()).destination).toBe("notes");
  await tester.say("The total is wrong");
  await tester.openOnly();
  await tester.approve("Seen: The total is wrong");
  await tester.logged("Seen: The total is wrong");
  await expect(tester.panel.locator('a[href="https://notes.test/draft"]')).toBeVisible();
});

test("[CUS-3.c] a plug-in whose code changed after the approval does not run", async ({ desk }) => {
  const { home } = desk;
  const plugin = {
    id: "notes",
    label: "Team notes",
    why: "You asked.",
    code: PLUGIN,
    receives: ["draft"],
    tools: ["note"],
    runs: { remark: "note" },
  };
  await home.play([{ when: "plug-in", moves: [{ plugin }, { say: "Have a look at the code." }] }]);
  const tester = await desk.start();
  await tester.say("Write a plug-in for the team notes");
  await tester.button("Approve and install").click();
  await expect.poll(async () => (await home.settings()).plugins).toMatchObject({ notes: {} });
  const isRunning = async () =>
    (await home.processes()).some(({ line }) => line.includes("installed/notes/plugin.mjs"));
  const [file] = home.files().filter(({ path }) => path.endsWith("installed/notes/plugin.mjs"));
  if (!file) throw new Error("The plug-in is not on the disk.");
  await writeFile(file.path, `console.error("changed");${PLUGIN}`);
  let isSeen = false;
  await tester.say("After the change");
  await expect
    .poll(async () => {
      isSeen ||= await isRunning();
      return home.noted("prompt").length;
    })
    .toBe(2);
  expect(isSeen).toBe(false);
  // With the approved code back in its place, the same plug-in runs.
  await writeFile(file.path, PLUGIN);
  await tester.newRemark("After it was put back");
  await expect.poll(isRunning).toBe(true);
});

test.describe("a small disk limit", () => {
  test.use({ setup: { settings: (): Json => ({ storage: { capMegabytes: 10 } }) } });

  test("[SPD-3.b] a full store refuses the picture, says so, and keeps the remark", async ({ desk }) => {
    const { home } = desk;
    const tester = await desk.start();
    await tester.say("The first");
    await expect(tester.card("Seen: The first").getByText("1 picture")).toBeVisible();
    const [picture] = home.files("data/pending/evidence");
    if (!picture) throw new Error("There is no picture.");
    await writeFile(picture.path, Buffer.alloc(9_999_000));
    await tester.newRemark("The second");
    await expect(tester.panel.getByText("The picture was not kept.")).toBeAttached();
    expect(home.evidenceBytes()).toBeLessThanOrEqual(10_000_000);
  });
});

test.describe("doctor", () => {
  const missing = (home: Home): Json => ({
    ai: "gone",
    ais: { gone: { ...home.robot, label: "Gone", command: "/nowhere/x" } },
  });
  test.use({ setup: { settings: missing } });

  test("[SPD-5.b][CHO-1.d] a missing AI is named in the panel and by doctor, with what to do", async ({
    desk,
  }) => {
    const tester = await desk.start();
    await tester.say("Keep this one");
    await expect(tester.button("Try again")).toBeVisible();
    await expect(tester.panel.getByText("Your remark is kept.").first()).toBeVisible();
    const { code, output } = await desk.home.command("doctor");
    expect(code).not.toBe(0);
    expect(output).toContain("Gone");
  });
});
