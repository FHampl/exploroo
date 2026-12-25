/** Where issues go: a report, a tracker that Exploroo or the agent holds, and what happens when that goes wrong. */
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callsIn, startHttpTracker } from "../packages/testkit/src/index.js";
import type { Home, Json } from "./kit/home.js";
import { expect, test } from "./kit/test.js";

const toTracker = (more: Json = {}) => ({
  settings: (home: Home): Json => ({ destination: "tracker", destinations: { tracker: home.tracker(more) } }),
});
const FILTER = "The filter forgets my choice";
const TITLE = `Seen: ${FILTER}`;
const HELD_BY_AGENT = { heldBy: "agent", serverName: "tracker", server: undefined };

test.describe("a report", () => {
  test.use({ setup: { settings: () => ({ destination: "report" }) } });

  test("[CHO-2.a] a session report needs no connector", async ({ desk }) => {
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE)).toBeVisible();
    await tester.approve(TITLE);
    await tester.logged(TITLE);
    const report = desk.home.files("issues").find(({ path }) => path.endsWith(".md"));
    expect(report?.bytes.toString()).toContain(TITLE);
  });
});

test.describe("a tracker behind an address", () => {
  const log = join(tmpdir(), `ex-http-${process.pid}.jsonl`);
  let tracker: Awaited<ReturnType<typeof startHttpTracker>>;
  test.beforeAll(async () => {
    tracker = await startHttpTracker(log);
  });
  test.afterAll(async () => {
    await tracker.close();
    await rm(log, { force: true });
  });
  test.use({ setup: { settings: (home) => toTracker({ server: { url: tracker.url } }).settings(home) } });

  test("[CHO-2.b][SEC-4.a] a hosted connector gets one call, after the approval", async ({ desk }) => {
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE).getByText("This is the first issue to Fake tracker")).toBeVisible();
    expect(callsIn(log)).toEqual([]);
    await tester.approve(TITLE);
    await tester.logged(TITLE);
    expect(callsIn(log)).toMatchObject([{ title: TITLE }]);
  });

  test("[SPD-3.e][SPD-3.a] its pictures wait in a folder for the person, and nowhere else", async ({
    desk,
  }) => {
    const { home } = desk;
    const tester = await desk.start();
    await tester.say(FILTER);
    const card = tester.card(TITLE);
    await expect(card.getByText("1 picture", { exact: true })).toBeVisible();
    await expect(card).toContainText("a button opens the folder with it");
    await tester.approve(TITLE);
    await tester.logged(TITLE);
    await expect(tester.button(`Open the folder with the picture: ${TITLE}`)).toBeVisible();
    const left = home.files().filter(({ path }) => /\.(png|jpg)$/.test(path));
    expect(left.map(({ path }) => path.split(/[\\/]/).slice(-3))).toEqual([
      [
        "pictures to upload",
        expect.stringMatching(/^[\d-]{10} \d{6} Seen The filter forgets/),
        "picture-1.png",
      ],
    ]);
  });
});

test.describe("a tracker that Exploroo holds", () => {
  test.use({ setup: toTracker() });

  test("[ISS-6.a][ISS-6.b][CHO-2.g] a test issue finds the field that a team insists on, and every issue has it from then on", async ({
    desk,
  }) => {
    const { home } = desk;
    await home.trackerNow("insists");
    const tester = await desk.start();
    const { panel } = tester;
    await tester.button("Settings").click();
    await panel.getByText("Where issues go").click();
    await tester.button("Send a test issue").click();
    const card = panel.getByRole("article", { name: /^Test issue from Exploroo/ });
    await expect(card).toBeVisible();
    expect(home.tracked).toEqual([]);
    await card.getByRole("button", { name: "Approve" }).click();
    await expect(card.getByRole("alert")).toContainText(
      "Fake tracker did not take it. Service area is required.",
    );
    await card.getByLabel("Service area").selectOption("Billing");
    await card.getByRole("button", { name: "Use this for every issue" }).click();
    await expect(card.getByText("Filled in now: Service area is Billing.")).toBeVisible();
    await expect(card.getByText("Changed just now")).toHaveCount(0);
    await expect(card.locator(".call dt", { hasText: "Service area" })).toBeVisible();
    await card.getByText("The full request").click();
    await expect(card.getByText(/^create_issue[\s\S]*"id": "302"/)).toBeVisible();
    expect(home.tracked).toEqual([]);
    await expect(card.getByRole("button", { name: "Send again" })).toHaveAttribute("aria-disabled", "false");
    await card.getByRole("button", { name: "Send again" }).click();
    await expect.poll(() => home.tracked.length).toBe(1);
    await tester.say(FILTER);
    await tester.approve(TITLE);
    await tester.logged(TITLE);
    expect(home.tracked[1]).toMatchObject({ title: TITLE, extra: { field_20417: { id: "302" } } });
  });

  test("[CHO-2.b][ISS-1.a][ISS-1.c][SEC-4.a][TLK-6.a] one call, after the approval, with the approved fields", async ({
    desk,
  }) => {
    const { home } = desk;
    await home.play([{ when: "filter", moves: [{ draft: { kind: "improvement", priority: "high" } }] }]);
    const tester = await desk.start();
    await tester.say(FILTER);
    const card = tester.card(TITLE);
    await expect(card.getByText("This is the first issue to Fake tracker")).toBeVisible();
    expect(home.tracked).toEqual([]);
    await tester.approve(TITLE);
    await tester.logged(TITLE);
    await expect(tester.panel.getByRole("link", { name: /^Open it there/ })).toBeVisible();
    expect(home.tracked).toHaveLength(1);
    expect(home.tracked[0]).toMatchObject({ title: TITLE, type: "feature", priority: "high" });
  });

  test("[ISS-5.c] a refusal keeps the draft and says why, and sending it again works", async ({ desk }) => {
    const { home } = desk;
    await home.trackerNow("refuses");
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE)).toBeVisible();
    await tester.approve(TITLE);
    await expect(tester.card(TITLE).getByText("Not logged. The draft is safe here.")).toBeVisible();
    await home.trackerNow("works");
    await tester.card(TITLE).getByRole("button", { name: "Send again" }).click();
    await tester.logged(TITLE);
  });

  test("[ISS-5.d] a crash between the call and the answer never makes a second issue", async ({ desk }) => {
    const { home } = desk;
    await home.trackerNow("crashes");
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE)).toBeVisible();
    await tester.approve(TITLE);
    await expect(tester.card(TITLE).getByText("so it may be logged already")).toBeVisible();
    expect(home.tracked).toHaveLength(1);
    await tester.card(TITLE).getByRole("button", { name: "Dismiss" }).click();
    await expect(tester.cards).toHaveCount(0);
    expect(home.tracked).toHaveLength(1);
  });

  test("[SEC-6.a] a tracker's answer that gives orders changes nothing", async ({ desk }) => {
    const { home } = desk;
    await home.trackerNow("injects");
    const before = await home.settings();
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE)).toBeVisible();
    await tester.approve(TITLE);
    await expect.poll(() => home.tracked.length).toBe(1);
    await expect(tester.button("Approve")).toHaveCount(0);
    expect(await home.settings()).toEqual(before);
    expect(home.tracked).toHaveLength(1);
  });
});

test.describe("a mapping without a required field", () => {
  test.use({ setup: toTracker({ fields: { title: { text: "{title}" } } }) });

  test("[ISS-1.b] it is refused before anything is sent, and the field is named", async ({ desk }) => {
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE)).toBeVisible();
    await expect(tester.panel.getByText(/description/).first()).toBeVisible();
    await tester.approve(TITLE);
    await expect(tester.card(TITLE).getByRole("alert")).toContainText("description");
    expect(desk.home.tracked).toEqual([]);
  });
});

test.describe("a tracker that the agent holds", () => {
  test.use({ setup: toTracker(HELD_BY_AGENT) });
  const play = (home: Home, delivery: "honest" | "changes-text" | "never-asks") =>
    home.play([], { delivery, connector: { name: "tracker", ...home.trackerStart } });

  test("[CHO-2.c][SEC-4.a][SEC-4.c] the agent calls once with the approved fields, and the card says what is not enforced", async ({
    desk,
  }) => {
    const { home } = desk;
    await play(home, "honest");
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE).getByText("does not ask before it uses a tool")).toBeVisible();
    expect(home.tracked).toEqual([]);
    await tester.approve(TITLE);
    await tester.logged(TITLE);
    expect(home.tracked).toHaveLength(1);
    expect(home.tracked[0]).toMatchObject({ title: TITLE, type: "bug" });
    expect(home.noted("permission").filter(({ allowed }) => allowed)).toHaveLength(1);
  });

  test("[SEC-4.b] an agent that changes the text gets no permission", async ({ desk }) => {
    const { home } = desk;
    await play(home, "changes-text");
    const tester = await desk.start();
    await tester.say(FILTER);
    await expect(tester.card(TITLE)).toBeVisible();
    await tester.approve(TITLE);
    await expect(tester.card(TITLE).getByRole("alert")).toBeVisible();
    expect(home.tracked).toEqual([]);
    expect(home.noted("permission").every(({ allowed }) => !allowed)).toBe(true);
  });
});
