/** The picture of a logged issue reaches the tracker, once the person has said yes to how, and never costs the issue. */
import type { Locator } from "@playwright/test";
import { attachedIn, type Storage, startHttpTracker, startStorage } from "../packages/testkit/src/index.js";
import type { Desk } from "./kit/desk.js";
import type { Home, Json } from "./kit/home.js";
import { test as base, expect } from "./kit/test.js";
import type { Tester } from "./kit/tester.js";

const FIRST = "The filter forgets my choice";
const SECOND = "The total is wrong";
const PICTURES = {
  start: {
    tool: "create_upload",
    fields: { filename: { text: "{name}" }, contentType: { text: "{type}" }, size: { text: "{size}" } },
  },
  finish: {
    tool: "add_attachments",
    issue: "issue_number",
    fields: { attachments: { value: ["{answer.attachments}"] } },
  },
};

const toTracker = (more: Json = {}) => ({
  settings: (home: Home): Json => ({
    destination: "tracker",
    destinations: { tracker: home.tracker(more) },
  }),
});

const test = base.extend<{ storage: Storage }>({
  storage: async ({ desk }, use) => {
    const { home } = desk;
    const storage = await startStorage(home.trackerLog);
    const hosted = await startHttpTracker(home.trackerLog);
    // A tracker with an address here is the only kind that may take a file here.
    const settings = await home.settings();
    const { tracker } = settings.destinations as { tracker: Json };
    if (tracker.heldBy === "exploroo") tracker.server = { url: hosted.url };
    await home.write(settings);
    await use(storage);
    await Promise.all([storage.close(), hosted.close()]);
  },
});

const rowOf = ({ panel }: Tester, remark: string): Locator =>
  panel.locator(".logged").filter({ hasText: `Seen: ${remark}` });

/** Says one thing and approves it once its picture is there. */
async function log(tester: Tester, remark: string): Promise<Locator> {
  await tester.say(remark);
  await tester.openOnly();
  const card = tester.card(`Seen: ${remark}`);
  await expect(card.getByText("1 picture")).toBeVisible();
  await tester.approve(`Seen: ${remark}`);
  await tester.logged(`Seen: ${remark}`);
  return rowOf(tester, remark);
}

async function sent(desk: Desk, remark: string): Promise<{ tester: Tester; row: Locator }> {
  const tester = await desk.start();
  return { tester, row: await log(tester, remark) };
}

const upload = (row: Locator) => row.getByRole("button", { name: /^Upload the picture/ });

test.describe("a tracker that Exploroo holds", () => {
  test.use({ setup: toTracker() });

  test("[SPD-3.f][CHO-2.k] Upload asks once how, brings the picture there, and the next one follows by itself", async ({
    desk,
    storage,
  }) => {
    const { home } = desk;
    const { tester, row } = await sent(desk, FIRST);
    await expect(row).toContainText("The picture is not in Fake tracker yet.");
    await upload(row).click();
    const ask = tester.card("Let Exploroo upload pictures to Fake tracker?");
    await expect(ask).toContainText("create_upload");
    await expect(ask).toContainText("add_attachments");
    await expect(row).toContainText("This needs your OK.");
    expect(storage.files.size).toBe(0);
    await ask.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(row).toContainText("The picture is in Fake tracker.");

    const [kept] = home.files().filter(({ path }) => /pictures to upload.*\.(png|jpe?g)$/.test(path));
    const [arrived] = [...storage.files.values()];
    expect(kept?.bytes.length).toBeGreaterThan(1000);
    expect(arrived?.bytes.equals(kept?.bytes ?? Buffer.alloc(0))).toBe(true);
    expect(attachedIn(home.trackerLog)).toMatchObject([
      { issue_number: 1, attachments: [{ url: [...storage.files.keys()][0], size: kept?.bytes.length }] },
    ]);

    await tester.say(SECOND);
    await tester.openOnly();
    const card = tester.card(`Seen: ${SECOND}`);
    await expect(card).toContainText("Once it is logged, its picture is uploaded with create_upload");
    await tester.approve(`Seen: ${SECOND}`);
    await expect(rowOf(tester, SECOND)).toContainText("The picture is in Fake tracker.");
    expect(attachedIn(home.trackerLog)).toMatchObject([{ issue_number: 1 }, { issue_number: 2 }]);
    expect(home.tracked).toHaveLength(2);
  });

  test("[SPD-3.f] a tracker without such tools says so and leaves the folder", async ({ desk }) => {
    const { row } = await sent(desk, FIRST);
    await upload(row).click();
    await expect(row).toContainText("Fake tracker has no tools that Exploroo can upload a picture with.");
    await expect(row.getByRole("button", { name: /^Open the folder with the picture/ })).toBeVisible();
    await expect(upload(row)).toHaveCount(0);
  });
});

test.describe("a tracker whose storage is full", () => {
  test.use({ setup: toTracker({ pictures: PICTURES }) });

  test("[SPD-3.f] the issue stays logged, and another try brings only the picture", async ({
    desk,
    storage,
  }) => {
    storage.isFull = true;
    const { row } = await sent(desk, FIRST);
    const told = row.getByRole("alert");
    await expect(told).toContainText("The picture is not in Fake tracker. The issue is logged");
    await expect(told).toContainText("(403)");
    await expect(told).not.toContainText("127.0.0.1");
    storage.isFull = false;
    await row.getByRole("button", { name: /^Try again to upload/ }).click();
    await expect(row).toContainText("The picture is in Fake tracker.");
    expect(desk.home.tracked).toHaveLength(1);
    expect(attachedIn(desk.home.trackerLog)).toHaveLength(1);
  });

  test("[SPD-3.f][SPD-3.d] a browser that is closed in the middle does not cost the picture", async ({
    desk,
    storage,
  }) => {
    storage.slowMs = 9000;
    const { row } = await sent(desk, FIRST);
    await expect(row).toContainText("Uploading the picture to Fake tracker");
    await desk.browser.close();
    await expect.poll(() => attachedIn(desk.home.trackerLog).length, { timeout: 20_000 }).toBe(1);
    await expect.poll(() => desk.home.hubPid(), { timeout: 20_000 }).toBeUndefined();
  });
});

test.describe("a tracker that the agent holds", () => {
  const held = { heldBy: "agent", serverName: "tracker", server: undefined, pictures: PICTURES };
  test.use({ setup: toTracker(held) });

  test("[SPD-3.f][SEC-3.c] its link into this computer is refused, and nothing is sent there", async ({
    desk,
    storage,
  }) => {
    await desk.home.play([], { connector: { name: "tracker", ...desk.home.trackerStart } });
    const { row } = await sent(desk, FIRST);
    await expect(row.getByRole("alert")).toContainText("not a public, secure one");
    expect(storage.files.size).toBe(0);
    expect(attachedIn(desk.home.trackerLog)).toEqual([]);
    expect(desk.home.tracked).toHaveLength(1);
  });
});
