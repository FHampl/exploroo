/** Marking across shadow roots and frames with one numbering, and frames nobody may read. */
import { expect, middleOf, OTHER_SITE, POINTING, RUNNING, SITE, type Tab, test } from "./open.js";

const inFrame = (tab: Tab, title: string, name: string) =>
  tab.page.frameLocator(`iframe[title="${title}"]`).locator(`[data-t=${name}]`);

async function clickAt(tab: Tab, at: { x: number; y: number }): Promise<void> {
  const before = (await tab.said("mark")).length;
  await tab.page.mouse.move(at.x - 1, at.y);
  await tab.page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await tab.said("mark")).length).toBe(before + 1);
}

test("[CTX-1.b] [TLK-1.b] marks in shadow roots and frames share one numbering", async ({ open }) => {
  const tab = await open("components.html", { state: POINTING });
  await inFrame(tab, "Payment form", "pay-amount").waitFor();
  await clickAt(tab, await middleOf(tab.at("city-lisbon")));
  const tag = await tab.page.locator("[data-testid=trip-lisbon] price-tag").boundingBox();
  await clickAt(tab, { x: (tag?.x ?? 0) + 40, y: (tag?.y ?? 0) + (tag?.height ?? 0) / 2 });
  await clickAt(tab, await middleOf(inFrame(tab, "Passenger details", "pax-error")));
  await clickAt(tab, await middleOf(inFrame(tab, "Payment form", "pay-amount")));

  const marks = await tab.said("mark");
  expect(marks.map(({ target }) => target.name)).toEqual([
    "Lisbon",
    "-610 EUR",
    "Please enter a vaild date",
    "1,030 USD",
  ]);
  expect(marks[1]?.target.selector).toContain(">>>");
  await expect
    .poll(async () => (await tab.marks()).map(({ number }) => number).sort())
    .toEqual(["1", "2", "3", "4"]);
  const outlines = async () => (await tab.looks()).filter(({ look }) => look.outline).length;
  await expect.poll(outlines).toBe(1);
  const signs = (await tab.looks()).filter(({ look }) => look.sign);
  expect(signs.map(({ frameId }) => frameId)).toEqual([0]);

  await tab.tellAll({ type: "remove-mark", number: 3 });
  await expect.poll(async () => (await tab.marks()).length).toBe(3);
});

test("[SEC-5.b] a card field in a frame of another allowed site is found where it is drawn", async ({
  open,
}) => {
  const tab = await open("components.html");
  const field = inFrame(tab, "Payment form", "pay-card");
  await field.waitFor();
  // Measured by hand, because Playwright leaves the frame's border out.
  const inner = await field.evaluate((one) => one.getBoundingClientRect().toJSON());
  const outer = await tab.page.locator("#cross").evaluate((frame) => {
    const { x, y } = frame.getBoundingClientRect();
    return { x: x + frame.clientLeft, y: y + frame.clientTop };
  });
  await expect
    .poll(async () => (await tab.areas())?.secrets)
    .toContainEqual({
      x: expect.closeTo(outer.x + inner.x, 0),
      y: expect.closeTo(outer.y + inner.y, 0),
      width: expect.closeTo(inner.width, 0),
      height: expect.closeTo(inner.height, 0),
    });
});

test("[SEC-5.b] a frame that does not answer is reported whole, also when it passes its key on", async ({
  open,
}) => {
  const tab = await open("components.html");
  await tab.page.frameLocator("#blocked").frameLocator("#inner").locator("[data-t=pay-card]").waitFor();
  await inFrame(tab, "Payment form", "pay-card").waitFor();
  const box = await tab.page.locator("#blocked").boundingBox();
  // The frame inside the blocked one is of a covered site and did get the key, from the wrong origin.
  await expect.poll(async () => (await tab.areas())?.opaque.length).toBe(1);
  const keys = (await tab.said("frame")).map(({ from }) => from);
  expect(keys).toContain(`http://blocked.localhost:${new URL(SITE).port}`);
  const [opaque] = (await tab.areas())?.opaque ?? [];
  expect(opaque?.x).toBeCloseTo(box?.x ?? 0, 0);
  expect(opaque?.width).toBeCloseTo(box?.width ?? 0, 0);
});

test("[SEC-1.a] a frame of a site the session does not cover stays off", async ({ open }) => {
  const tab = await open("components.html", { state: { ...RUNNING, sites: [SITE] } });
  await inFrame(tab, "Payment form", "pay-now").click();
  await inFrame(tab, "Passenger details", "pax-next").click();
  await expect.poll(async () => (await tab.steps()).some((step) => step.includes("Continue"))).toBe(true);
  const places = (await tab.said("journey")).flatMap(({ steps }) => steps.map(({ place }) => place.origin));
  expect(places).not.toContain(OTHER_SITE);
  await expect.poll(async () => (await tab.areas())?.opaque.length).toBe(2);
});
