/** Drives what a person does when a tracker did not take an issue, and the test issue that finds it out early. */
import { expect } from "@playwright/test";
import { openState, sentBy, test } from "./open.js";

test("[ISS-6.a][ISS-6.b] the wanted value is picked on the draft, and sending again comes second", async ({
  page,
}) => {
  await openState(page, "refused");
  await expect(page.getByRole("alert")).toContainText("Service area is required.");
  await expect(page.locator(".main")).toHaveText("Use this for every issue");
  await page.getByRole("button", { name: "Use this for every issue" }).click();
  await expect(page.getByText("Choose or type a value first.")).toBeVisible();
  await page.getByLabel("Service area").selectOption("Billing");
  await page.getByLabel("Reporting team").fill("Checkout");
  await page.getByRole("button", { name: "Use this for every issue" }).click();
  expect(await sentBy(page)).toEqual([
    {
      type: "decision",
      action: "fill",
      draftId: "total",
      values: [
        { field: "field_20417", option: 1 },
        { field: "field_20418", text: "Checkout" },
      ],
    },
  ]);
  await expect(page.getByText("Finding where Team tracker takes this.")).toBeVisible();
});

test("[ISS-6.a] the whole answer of the tracker is one press away", async ({ page }) => {
  await openState(page, "refused");
  await expect(page.getByText('"allowedValues"')).toBeHidden();
  await page.getByText("What Team tracker answered").click();
  await expect(page.getByText('"allowedValues"')).toBeVisible();
});

test("[ISS-6.c] a field gets another value, a kind another word, and a new field is added", async ({
  page,
}) => {
  await openState(page, "receives");
  await page.getByText("Where issues go").click();
  await page.getByText("What Team tracker receives").click();
  await page.getByLabel("projectKey", { exact: true }).fill("SHOP");
  await page.getByLabel("priority", { exact: true }).fill("");
  await page.getByText("Its words: bug, feature, question").click();
  await page.getByLabel("bug becomes").fill("Defect");
  await page.getByLabel("Its name", { exact: true }).fill("severity");
  await page.getByLabel("What it gets").fill("minor");
  await page.locator(".setting[open]").getByRole("button", { name: "Save" }).click();
  const at = (name: string) => ["destinations", "team", "fields", name];
  expect(await sentBy(page)).toEqual([
    {
      type: "decision",
      action: "change",
      changes: [
        { path: at("type"), value: { text: "{kind}", translate: { bug: "Defect", improvement: "feature" } } },
        { path: at("priority"), value: null },
        { path: at("projectKey"), value: { text: "SHOP" } },
        { path: at("severity"), value: { text: "minor" } },
      ],
    },
  ]);
});

test("[CHO-2.g] a test issue is one press in the settings, and opens on the desk by itself", async ({
  page,
}) => {
  await openState(page, "receives");
  await page.getByText("Where issues go").click();
  await page.getByRole("button", { name: "Send a test issue" }).click();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "test-destination" }]);
});

test("[ISS-6.d] the settings take the address where an issue opens, and say Saved only once they hold it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openState(page, "receives");
  await page.getByText("Where issues go").click();
  await page.getByText("Where an issue opens").click();
  await page.getByLabel("Address of an issue").fill("https://desk.test/tracker/{id}");
  await page.getByLabel("Address of an issue").press("Enter");
  const change = { path: ["destinations", "team", "page"], value: "https://desk.test/tracker/{id}" };
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "change", changes: [change] }]);
  await expect(page.getByText("Saved. It counts from the next issue.")).toHaveCount(0);
  await page.evaluate((address) => {
    const { panel, store } = window;
    const { state } = store.model.value;
    const { destination } = state?.overview ?? {};
    if (!state || !destination?.tracker) return;
    const tracker = { ...destination.tracker, page: address };
    panel.say({ ...state, overview: { ...state.overview, destination: { ...destination, tracker } } });
  }, change.value);
  await expect(page.getByText("Saved. It counts from the next issue.")).toBeVisible();
  await page.screenshot({ path: "packages/extension/gallery/.shots/page-saved.png" });
});
