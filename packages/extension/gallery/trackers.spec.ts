/** Adding a tracker by picking a connector: what is asked, what is shown before the yes, and what is then saved. */
import { expect } from "@playwright/test";
import { openLine, openState, sentBy, test } from "./open.js";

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

test("[CHO-2.h] [CHO-2.j] it shows how you log issues there and where that is from, and lets you pick the rest", async ({
  page,
}) => {
  await openState(page, "tracker-learning");
  await expect(page.getByText("Looking up how you already log issues there.")).toBeVisible();
  await openState(page, "tracker-learned");
  const card = page.getByRole("article");
  await expect(card).toContainText("bug as Defect, improvement as Story, question as Task");
  await expect(card).toContainText("From: your note in orders");
  const use = page.getByRole("button", { name: "Send my issues there" });
  await expect(use).toBeDisabled();
  await card.getByLabel("Site").selectOption("Orders America");
  await expect(use).toBeEnabled();
  await page.getByLabel("Reporting team").selectOption("Checkout");
  await expect(page.getByLabel("Service area").getByRole("option")).toHaveText(["Billing", "Orders"]);
  await page.getByLabel("Service area").selectOption("Orders");
  await use.click();
  const extra = {
    value: { field_20417: { id: "301" }, field_20418: { id: "9" } },
    says: { field_20417: "Service area: Orders", field_20418: "Reporting team: Checkout" },
  };
  expect(await sentBy(page)).toMatchObject([
    {
      changes: [
        { value: { fields: { siteId: { text: "site-1" }, projectKey: { text: "ORD" }, extra } } },
        {},
      ],
    },
  ]);
});
