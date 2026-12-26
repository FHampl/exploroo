/** Issues that left by themselves are opened, read and changed where they are, only by the person's own press. */
import type { Locator } from "@playwright/test";
import type { Desk } from "./kit/desk.js";
import type { Home, Json } from "./kit/home.js";
import { expect, test } from "./kit/test.js";
import type { Tester } from "./kit/tester.js";

const REMARK = "The filter forgets my choice";
const TITLE = `Seen: ${REMARK}`;
const HELD_BY_AGENT = { heldBy: "agent", serverName: "tracker", server: undefined };

/** Nothing asks before an issue is sent. */
const toTracker = (more: Json = {}) => ({
  settings: (home: Home): Json => ({
    destination: "tracker",
    destinations: { tracker: home.tracker({ approval: false, ...more }) },
  }),
});

const issueIn = ({ panel }: Tester): Locator => panel.locator(".logged").first();
const editIn = (issue: Locator) => issue.getByRole("button", { name: /^Edit the logged issue/ });

/** Says one thing, which is sent at once, and opens the issue it became. */
async function sentAndOpened(desk: Desk): Promise<{ tester: Tester; issue: Locator }> {
  const tester = await desk.start();
  await tester.say(REMARK);
  await tester.logged(TITLE);
  const issue = issueIn(tester);
  await issue.getByRole("button", { name: `What was sent: ${TITLE}` }).click();
  return { tester, issue };
}

async function saveTitle(issue: Locator, title: string, place: string): Promise<void> {
  await issue.getByLabel("Title").fill(title);
  await issue.getByRole("button", { name: `Save in ${place}` }).click();
}

test.describe("a file", () => {
  const file = (home: Home) => ({
    kind: "file",
    label: "Notes",
    path: `${home.folder}/issues/exploroo-issues.md`,
    approval: false,
  });
  test.use({
    setup: { settings: (home) => ({ destination: "notes", destinations: { notes: file(home) } }) },
  });

  test("[ISS-7.a][ISS-7.b] an issue that nobody approved is read, and written again in its place", async ({
    desk,
  }) => {
    const { tester, issue } = await sentAndOpened(desk);
    await expect(issue.locator(".said")).toContainText(REMARK);
    await issue.getByText("Everything, with the exact text").click();
    await expect(issue.getByLabel("Exactly what was sent")).toContainText(TITLE);
    await editIn(issue).click();
    await saveTitle(issue, "The filter is lost on reload", "Notes");
    await expect(issue).toContainText("Changed in Notes.");
    expect(desk.home.issues()).toContain("The filter is lost on reload");
    expect(desk.home.issues()).not.toContain(TITLE);
    await tester.say("Another thing");
    await tester.logged("Seen: Another thing");
    expect(desk.home.issues().match(/^## /gm)).toHaveLength(2);
  });
});

for (const [holder, more] of [
  ["Exploroo", {}],
  ["the agent", HELD_BY_AGENT],
] as const) {
  test.describe(`a tracker that ${holder} holds`, () => {
    const changes = {
      tool: "update_issue",
      issue: "issue_number",
      fields: { title: { text: "{title}" }, description: { text: "{body}" } },
    };
    test.use({ setup: toTracker({ ...more, changes }) });

    test(`[ISS-7.b][ISS-7.c] through ${holder} the first change shows its call, the second goes at once`, async ({
      desk,
    }) => {
      const { home } = desk;
      if (holder === "the agent")
        await home.play([], { connector: { name: "tracker", ...home.trackerStart } });
      const { issue } = await sentAndOpened(desk);
      await editIn(issue).click();
      await saveTitle(issue, "The filter is lost on reload", "Fake tracker");
      await expect(issue).toContainText("This is the first change in Fake tracker");
      expect(home.changed).toEqual([]);
      await issue.getByRole("button", { name: "Send the change" }).click();
      await expect(issue).toContainText("Changed in Fake tracker.");
      expect(home.changed).toMatchObject([{ issue_number: 1, title: "The filter is lost on reload" }]);
      await editIn(issue).click();
      await saveTitle(issue, "The filter is lost", "Fake tracker");
      await expect(issue.locator(".logged-title")).toHaveText("The filter is lost");
      expect(home.changed).toHaveLength(2);
      expect(home.tracked).toHaveLength(1);
    });
  });
}

test.describe("a tracker nobody has looked at yet", () => {
  test.use({ setup: toTracker() });

  test("[ISS-7.d][ISS-7.e] Edit finds the tool and asks once, and a change that is refused keeps the text", async ({
    desk,
  }) => {
    const { home } = desk;
    const { tester, issue } = await sentAndOpened(desk);
    await editIn(issue).click();
    const ask = tester.card("Let Exploroo change issues in Fake tracker?");
    await expect(ask).toContainText("update_issue");
    await expect(issue.getByLabel("Title")).toHaveCount(0);
    await ask.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(issue.getByLabel("Title")).toBeVisible();
    await home.trackerNow("refuses");
    await saveTitle(issue, "The filter is lost on reload", "Fake tracker");
    await issue.getByRole("button", { name: "Send the change" }).click();
    await expect(issue.getByRole("alert")).toContainText("The issue is locked.");
    await expect(issue.locator(".logged-title")).toHaveText(TITLE);
    await home.trackerNow("works");
    await issue.getByRole("button", { name: "Edit again" }).click();
    await expect(issue.getByLabel("Title")).toHaveValue("The filter is lost on reload");
    await issue.getByRole("button", { name: "Save in Fake tracker" }).click();
    await issue.getByRole("button", { name: "Send the change" }).click();
    await expect(issue).toContainText("Changed in Fake tracker.");
    expect(home.changed).toMatchObject([{ issue_number: 1, title: "The filter is lost on reload" }]);
    expect(home.tracked).toHaveLength(1);
  });
});
