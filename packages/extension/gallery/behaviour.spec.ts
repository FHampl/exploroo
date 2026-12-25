/** Drives the real panel the way a person does, by keyboard and by pointer. */
import { expect, type Page } from "@playwright/test";
import { callsBy, openState, sentBy, test } from "./open.js";

/** Opens one line of the settings, by its name. */
const openLine = (page: Page, name: string) =>
  page.locator(".setting > summary", { hasText: new RegExp(`^${name}`) }).click();

/** Tabs until the control with this name has the focus, as a person without a mouse would. */
async function tabTo(page: Page, name: RegExp): Promise<void> {
  for (let presses = 0; presses < 40; presses++) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    const label = (await focused.getAttribute("aria-label")) ?? (await focused.innerText());
    if (name.test(label)) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

test("[DSN-1.b] [ISS-5.b] a draft is edited, approved and the next one opened by keyboard only", async ({
  page,
}) => {
  await openState(page, "draft");
  await tabTo(page, /^Edit$/);
  expect(await page.locator(":focus").evaluate((element) => getComputedStyle(element).outlineStyle)).toBe(
    "solid",
  );
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Total ignores the quote");
  await tabTo(page, /^Save$/);
  await page.keyboard.press("Enter");
  expect(await sentBy(page)).toMatchObject([
    { action: "edit", draftId: "total", text: { title: "Total ignores the quote", kind: "bug" } },
  ]);
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  await page.evaluate(() => {
    const draft = window.store.drafts.value[0];
    const text = draft && { ...draft.text, title: "Total ignores the quote" };
    if (draft && text) window.panel.say({ type: "draft", draft: { ...draft, text, fingerprint: "print-2" } });
  });
  await tabTo(page, /^Approve$/);
  await page.keyboard.press("Enter");
  expect((await sentBy(page))[1]).toMatchObject({
    action: "approve",
    drafts: [{ id: "total", fingerprint: "print-2" }],
  });
  await expect(page.locator("main")).toBeFocused();
  await tabTo(page, /Delivery instructions/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article")).toContainText("Delivery instructions label is cut off");
});

test("[TLK-7.a] Space turns it on and off, a key held down does not flicker it, Esc throws away", async ({
  page,
}) => {
  await openState(page, "first-remark");
  await page.getByRole("button", { name: "Start listening" }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.keyboard.press("Escape");
  const on = ["talk", "keep-listening"];
  expect(await callsBy(page)).toEqual([...on, "stop-talking send", ...on, "stop-talking throw-away"]);
});

test("[TLK-7.a] the button is a switch, however long it is held down", async ({ page }) => {
  await page.clock.install();
  await openState(page, "first-remark");
  await page.getByRole("button", { name: "Start listening" }).hover();
  await page.mouse.down();
  await page.clock.fastForward(1000);
  await page.mouse.up();
  expect(await callsBy(page)).toEqual(["talk", "keep-listening"]);
  await page.getByRole("button", { name: /Listening|Stop listening/ }).click();
  expect(await callsBy(page)).toEqual(["talk", "keep-listening", "stop-talking send"]);
});

test("[ISS-5.a] several drafts are chosen and merged", async ({ page }) => {
  await openState(page, "draft");
  await page.getByRole("button", { name: "Choose several" }).click();
  await page.getByLabel(/Order total/).check();
  await page.getByLabel(/Should Save/).check();
  await page.getByRole("button", { name: "Merge into one" }).click();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "merge", draftIds: ["total", "save"] }]);
});

test("[ISS-3.a] your own words stay above the draft while it is edited", async ({ page }) => {
  await openState(page, "editing");
  await page.getByLabel("Title").fill("Something else entirely");
  await expect(page.locator(".said").first()).toContainText("does not match the quote");
});

test("[SEC-6.a] text from a page is shown as text, never as markup", async ({ page }) => {
  await openState(page, "draft");
  const attack = '<img src=x onerror="document.title=1"><b>hi</b>';
  await page.evaluate((text) => {
    const draft = window.store.drafts.value[0];
    if (!draft) return;
    const link = "javascript:document.title=1";
    window.panel.say({ type: "draft", draft: { ...draft, text: { ...draft.text, title: text } } });
    window.panel.say({ type: "draft", draft: { ...draft, id: "x", status: "logged", link } });
  }, attack);
  await expect(page.getByRole("heading", { name: attack })).toBeVisible();
  await expect(page.locator(".logged a")).toHaveCount(0);
  await expect(page).toHaveTitle("Exploroo");
});

test("[ISS-5.b] a logged issue opens with one click, its file through the hub", async ({ page }) => {
  await openState(page, "draft");
  await page.evaluate(() => {
    const draft = window.store.drafts.value[0];
    if (!draft) return;
    const link = "/Users/sam/Exploroo/exploroo-issues.md";
    window.panel.say({ type: "draft", draft: { ...draft, id: "x", status: "logged", link } });
  });
  await expect(page.locator(".logged")).toContainText("/Users/sam/Exploroo/exploroo-issues.md");
  await page.getByRole("button", { name: "Open the file" }).click();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "open", draftId: "x" }]);
});

test("[TLK-7.f] the wave rises with the voice, rests in quiet, and stays still with reduced motion", async ({
  page,
}) => {
  await openState(page, "draft");
  await page.getByRole("button", { name: "Start listening" }).click();
  const wave = page.locator(".wave-live svg");
  await expect(wave).toHaveCount(0);
  const heightAt = async (level: number) => {
    await page.evaluate((value) => window.panel.level(value), level);
    await page.waitForTimeout(250);
    return (await wave.locator("path").boundingBox())?.height ?? 0;
  };
  expect(await heightAt(1)).toBeGreaterThan((await heightAt(0.1)) * 1.5);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(wave.locator("path")).toHaveCSS("animation-name", "none");
  await page.evaluate(() => window.panel.level(0));
  await expect(wave).toHaveCount(0);
  await page.screenshot({ path: "packages/extension/gallery/.out/listening.png" });
  await page.evaluate(() => window.panel.level(0.8));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.screenshot({ path: "packages/extension/gallery/.out/listening-loud.png" });
});

test("[CUS-2.b] a guarded change is applied only by the person's own press", async ({ page }) => {
  await openState(page, "approval");
  expect(await sentBy(page)).toEqual([]);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "answer", askId: "k1", allow: true }]);
});

test("[CHO-1.c] the AI is switched in settings and the drafts are still there", async ({ page }) => {
  await openState(page, "draft");
  await page.getByRole("button", { name: "Settings" }).click();
  await openLine(page, "AI");
  await page.getByRole("button", { name: "Use Codex" }).click();
  await openLine(page, "Sites");
  await page.getByRole("button", { name: "Remove https://staging" }).click();
  expect(await sentBy(page)).toMatchObject([
    { action: "change", changes: [{ path: ["ai"], value: "codex" }] },
    { action: "change", changes: [{ path: ["sites", "https://staging.orders.example"], value: null }] },
  ]);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("article")).toContainText("Order total");
});

test("[SEC-4.a] the first issue to a place shows its exact text, and only then joins Approve all", async ({
  page,
}) => {
  await openState(page, "first-in-list");
  await expect(page.getByRole("button", { name: "Approve 2 of 3" })).toBeVisible();
  await page.getByRole("button", { name: /Order total/ }).click();
  await page.getByRole("region", { name: "Exactly what will be sent" }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Approve all 3" })).toBeAttached();
  expect(await sentBy(page)).toEqual([]);
});

test("[SPD-5.b] a missing sign-in shows its command, and a missing voice one button", async ({ page }) => {
  await openState(page, "settings-signed-out");
  await expect(page.locator(".command code").first()).toHaveText("exploroo connect team");
  await openLine(page, "Voice");
  await page.getByRole("button", { name: "Install the voice" }).click();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "install-voice" }]);
});

test("[TLK-2.a] the natural voice is one button away, and then one of a few can be chosen", async ({
  page,
}) => {
  await openState(page, "off-natural");
  await expect(page.getByText("A natural one is a download of 360 MB, once.")).toBeVisible();
  await page.getByRole("button", { name: "Get the natural voice" }).click();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "install-voice" }]);
  await openState(page, "settings");
  await openLine(page, "Voice");
  await expect(page.getByRole("button", { name: "Get the natural voice" })).toHaveCount(0);
  await page.getByLabel("Exploroo speaks as").selectOption({ label: "Michael, a man's voice" });
  expect(await sentBy(page)).toMatchObject([
    { type: "decision", action: "change", changes: [{ path: ["speech", "voice"], value: "michael" }] },
  ]);
});

test("[SEC-1.a] outside the session's sites talk and point are off, drafts work and the site can be added", async ({
  page,
}) => {
  await openState(page, "outside");
  await expect(page.getByRole("heading", { name: "This site is not part of the session" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start listening" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Point" })).toBeDisabled();
  await expect(page.locator("header")).not.toContainText("Inbox");
  await page.getByRole("button", { name: "Add this site" }).click();
  expect(await callsBy(page)).toEqual(["start"]);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  expect(await sentBy(page)).toMatchObject([{ action: "approve", drafts: [{ id: "total" }] }]);
});

test("[CHO-1.d] a remark kept by a problem can be thrown away", async ({ page }) => {
  await openState(page, "failed");
  await page.getByRole("button", { name: "Throw it away" }).click();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "forget", remarkId: "r9" }]);
  await expect(page.getByRole("button", { name: "Try again" })).toBeDisabled();
});

test("[CUS-3.a] a plug-in says what runs by itself, and that it becomes a place for issues", async ({
  page,
}) => {
  await openState(page, "plugin");
  const card = page.getByRole("article");
  await expect(card).toContainText("with every remark: find_related");
  await expect(card).toContainText("when you approve an issue for it: send_issue");
  await expect(card).toContainText("after every logged issue: append_entry");
  await expect(card).toContainText("Approving also adds it as a place for issues.");
  await page.evaluate(() => {
    const ask = window.store.model.value.asks[0];
    if (ask?.kind === "plugin") window.panel.say({ ...ask, runs: {} });
  });
  await expect(card).toContainText("only when your AI calls it");
  await expect(card).not.toContainText("place for issues");
});

test("[CHO-2.e] a tracker is added by picking it and saying yes once, with nothing to fill in", async ({
  page,
}) => {
  await openState(page, "settings");
  await openLine(page, "Where issues go");
  await page.getByText("Add a tracker").click();
  await expect.poll(() => sentBy(page)).toEqual([{ type: "decision", action: "find-trackers" }]);
  await openState(page, "trackers");
  await expect(page.getByRole("button", { name: "Pick Jira" })).toHaveCount(0);
  await page.getByRole("button", { name: "Pick our-tracker" }).click();
  const from = { name: "our-tracker", folder: "/Users/you/git/orders" };
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "read-tracker", from }]);
  await openState(page, "tracker-ready");
  await expect(page.getByRole("article")).toContainText("the kind: improvement as feature");
  expect(await sentBy(page)).toEqual([]);
  await page.getByRole("button", { name: "Send my issues there" }).click();
  const value = { heldBy: "agent", serverName: from.name, folder: from.folder, tool: "create_issue" };
  expect(await sentBy(page)).toMatchObject([
    {
      action: "change",
      changes: [
        { path: ["destinations", "our-tracker"], value: { ...value, approval: true } },
        { path: ["destination"], value: "our-tracker" },
      ],
    },
  ]);
});

test("[CHO-2.f] what the tool insists on is asked for, and nothing can be sent without it", async ({
  page,
}) => {
  await openState(page, "tracker-needs");
  const use = page.getByRole("button", { name: "Send my issues there" });
  await expect(use).toBeDisabled();
  await page.getByLabel("siteId").fill("orders");
  await expect(use).toBeDisabled();
  await expect(page.getByLabel("projectKey")).toHaveAccessibleDescription(/such as ORD in ORD-12/);
  await page.getByLabel("projectKey").fill(" ORD ");
  await use.click();
  expect(await sentBy(page)).toMatchObject([
    { changes: [{ value: { fields: { siteId: { text: "orders" }, projectKey: { text: "ORD" } } } }, {}] },
  ]);
});

test("a plug-in that takes issues is chosen in settings like any other place", async ({ page }) => {
  await openState(page, "settings");
  await openLine(page, "Where issues go");
  await page.getByRole("button", { name: "Use Changelog writer" }).click();
  expect(await sentBy(page)).toMatchObject([
    { action: "change", changes: [{ path: ["destination"], value: "changelog" }] },
  ]);
});

test("[ISS-5.a] while typing, the panel says if it is a new remark or a correction, and one press switches", async ({
  page,
}) => {
  await openState(page, "draft");
  const field = page.getByLabel("Type a remark");
  await expect(field).toHaveAttribute("placeholder", "or type a remark");
  await field.fill("Save is grey");
  await expect(field).toHaveAccessibleDescription("This is a new remark.");
  await page.getByRole("button", { name: "Correct the draft instead" }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(
    "Corrects the draft “Order total is 30.00 higher than the quote”",
  );
  await page.getByRole("button", { name: "New remark instead" }).click();
  await page.keyboard.press("Enter");
  expect((await sentBy(page))[0]).not.toHaveProperty("about");
  await page.getByRole("button", { name: /Delivery instructions/ }).click();
  await expect(field).toHaveAttribute("placeholder", "or correct it");
});

test("[ISS-3.a] a typed remark reads as written, a spoken one as said", async ({ page }) => {
  await openState(page, "question");
  await expect(page.getByText("You wrote")).toBeVisible();
  await openState(page, "thinking");
  await expect(page.getByText("You said")).toBeVisible();
});
