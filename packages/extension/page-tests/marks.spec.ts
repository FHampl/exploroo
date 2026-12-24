/** Marks: tied to what they circle, still once drawn, in the ink of their kind, and open to questions. */
import { expect, launch, middleOf, openTab, POINTING, SHOTS, type Tab, test } from "./open.js";

const middle = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) => ({
  x: x + width / 2,
  y: y + height / 2,
});
const strokes = async (tab: Tab) => (await tab.marks()).map(({ stroke }) => stroke);

test("[TLK-1.b] a drawn region is tied to what it covers", async ({ open }) => {
  const tab = await open("dashboard.html", { state: POINTING });
  const { mouse } = tab.page;
  const { x, y } = await middleOf(tab.at("revenue"));
  await mouse.move(x - 60, y - 40);
  await mouse.down();
  for (let step = 0; step <= 20; step += 1)
    await mouse.move(x - 60 * Math.cos(step / 3.18), y - 40 * Math.sin(step / 3.18) - 5);
  await mouse.up();
  await expect.poll(async () => (await tab.said("mark")).length).toBe(1);
  const [mark] = await tab.said("mark");
  expect(mark).toMatchObject({ how: "drawn", target: { kind: "region", role: "region" } });
  expect(mark?.target.name).toContain("48,210");
});

test("[CTX-1.b] on a chart the mark is the point, not the whole chart", async ({ open }) => {
  const tab = await open("dashboard.html", { state: POINTING });
  await tab.clickOn("chart");
  await expect.poll(async () => (await tab.marks()).length).toBe(1);
  const [mark] = await tab.said("mark");
  expect(mark?.target).toMatchObject({ role: "canvas", selector: "#chart" });
  expect(mark?.target.state).toContain("pointed at 50% across, 50% down");
  expect((await strokes(tab))[0]?.width).toBeLessThan(130);
});

test("[CTX-1.b] a disabled button that lets the pointer through is still the one meant", async ({ open }) => {
  const tab = await open("app.html", { state: POINTING });
  await tab.at("refresh").evaluate((button: HTMLButtonElement) => {
    button.disabled = true;
    button.style.pointerEvents = "none";
  });
  await tab.clickOn("refresh");
  await expect.poll(async () => (await tab.said("mark"))[0]?.target.name).toBe("Refresh");
  expect((await tab.said("mark"))[0]?.target.state).toContain("disabled");
});

test("[DSN-1.c] a mark follows its element, dims under a sticky header and hides when scrolled away", async ({
  open,
}) => {
  const tab = await open("dashboard.html", { state: POINTING });
  await tab.clickOn("km-6");
  await expect.poll(async () => (await tab.marks()).length).toBe(1);
  const scrollTo = (top: number) =>
    tab.page.locator(".scroll").evaluate((box, to) => {
      box.scrollTop = to;
    }, top);
  await scrollTo(30);
  const cell = middle((await tab.at("km-6").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 });
  await expect.poll(async () => middle((await strokes(tab))[0] ?? cell).y).toBeCloseTo(cell.y, -1);
  const offset = await tab
    .at("km-6")
    .evaluate(
      (one) => one.getBoundingClientRect().top - (one.closest(".scroll")?.getBoundingClientRect().top ?? 0),
    );
  await scrollTo(30 + offset);
  await expect.poll(async () => (await tab.marks())[0]).toMatchObject({ isBehind: true, isAway: false });
  await scrollTo(600);
  await expect.poll(async () => (await tab.marks())[0]?.isAway).toBe(true);
  expect((await tab.measure())?.marks).toMatchObject([{ number: 1, shown: false }]);
});

test("[DSN-1.c] a stroke is drawn once, and bringing the layer back does not draw it again", async ({
  open,
}) => {
  const tab = await open("app.html", { state: POINTING });
  await tab.clickOn("total");
  await expect.poll(async () => (await tab.marks())[0]?.moving).toBe(0);
  const before = await strokes(tab);
  // Taken out and put back, the layer would play every animation it still has from the start.
  await tab.page.evaluate(() => {
    for (const node of document.documentElement.children) if (node.tagName === "DIV") node.remove();
  });
  const moving: (number | undefined)[] = [];
  for (let look = 0; look < 8; look += 1) moving.push((await tab.marks())[0]?.moving);
  expect(moving.every((count) => count === 0)).toBe(true);
  expect(await strokes(tab)).toEqual(before);
});

test("[DSN-1.c] with reduced motion nothing is animated", async ({ open }) => {
  const tab = await open("app.html", {
    state: { ...POINTING, sign: { state: "listening", waiting: 0 } },
    before: (page) => page.emulateMedia({ reducedMotion: "reduce" }),
  });
  await tab.clickOn("total");
  await expect.poll(async () => (await tab.marks()).length).toBe(1);
  expect((await tab.marks())[0]?.moving).toBe(0);
});

test("[ISS-2.a] a mark takes the shape of its kind, and goes when it is told to", async ({ open }) => {
  const tab = await open("app.html", { state: POINTING });
  for (const name of ["total", "refresh", "route"]) await tab.clickOn(name);
  await expect.poll(async () => (await tab.marks()).map(({ number }) => number)).toEqual(["1", "2", "3"]);
  const kinds = async () => (await tab.marks()).map(({ kind }) => kind);
  expect(await kinds()).toEqual(["bug", "bug", "bug"]);
  await tab.tellAll({ type: "mark-kind", number: 2, kind: "improvement" });
  await tab.tellAll({ type: "mark-kind", number: 3, kind: "question" });
  await expect.poll(kinds).toEqual(["bug", "improvement", "question"]);
  const [, underline] = await strokes(tab);
  expect(underline?.height).toBeLessThan(12);
  await tab.tellAll({ type: "remove-mark", number: 1 });
  await expect.poll(async () => (await tab.marks()).map(({ number }) => number)).toEqual(["2", "3"]);
  await tab.tellAll({ type: "clear-marks" });
  await expect.poll(async () => (await tab.marks()).length).toBe(0);
});

test("[TLK-1.b] the twenty-first mark is taken off the page again", async ({ open }) => {
  const tab = await open("dashboard.html", { state: POINTING });
  const { x, y } = await middleOf(tab.at("revenue"));
  for (let count = 0; count < 21; count += 1) await tab.page.mouse.click(x, y);
  await expect.poll(async () => (await tab.said("mark")).length).toBe(21);
  await expect.poll(async () => (await tab.marks()).map(({ number }) => number).at(-1)).toBe("20");
  expect(await tab.marks()).toHaveLength(20);
});

test("[CTX-1.b] the worker can ask for one mark in detail and for the outline", async ({ open }) => {
  const tab = await open("app.html", { state: POINTING });
  await tab.clickOn("refresh");
  await expect.poll(async () => (await tab.marks())[0]?.number).toBe("1");
  expect(await tab.ask({ type: "element", number: 1 })).toMatchObject({
    name: "Refresh",
    selector: '[data-testid="refresh"]',
    attributes: { type: "button", "data-testid": "refresh" },
    styles: { display: "inline-block" },
  });
  expect(await tab.ask({ type: "element", number: 9 })).toBeNull();
  expect(await tab.ask({ type: "outline" })).toEqual([
    "navigation · Main",
    "  link · New order",
    "  link · Leave",
    "main",
    "  heading 1 · Orders",
    "  button · Refresh",
    "  button · Open report",
    "  form · Search orders",
    "    textbox · Find (empty)",
    "    button · Search",
    "  textbox · Customer (empty)",
    "  textbox · Password (secret field, not read)",
    "  checkbox · Rush order (not checked)",
    "  combobox · Window (filled, value not read)",
    "  textbox · Note (filled, value not read)",
    "  iframe · Passenger details",
  ]);
});

test("[CTX-1.b] role and name agree with the browser's own accessibility tree", async ({ open }) => {
  const tab = await open("app.html", { state: POINTING });
  const cdp = await tab.page.context().newCDPSession(tab.page);
  const { root } = await cdp.send("DOM.getDocument");
  const selector = "h1,nav a,button,input,select";
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
  const wanted: string[] = [];
  for (const [index, nodeId] of nodeIds.entries()) {
    const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    wanted.push(`${nodes[0]?.role?.value} ${nodes[0]?.name?.value}`.toLowerCase());
    const { x, y } = await middleOf(tab.page.locator(selector).nth(index));
    await tab.page.mouse.click(x, y);
  }
  await expect.poll(async () => (await tab.said("mark")).length).toBe(nodeIds.length);
  const ours = (await tab.said("mark")).map(({ target }) => `${target.role} ${target.name}`.toLowerCase());
  expect(ours).toEqual(wanted);
});

test("[DSN-1.a] pictures of the marks on light, dark and busy pages", async () => {
  test.skip(!process.env.SHOTS, "only when someone wants to look: SHOTS=1");
  for (const scale of [1, 2]) {
    const browser = await launch(scale);
    for (const look of ["light", "dark", "busy"]) {
      const sign = { state: "listening" as const, waiting: 0 };
      const tab = await openTab(browser, `looks.html?${look}`, { state: { ...POINTING, sign } });
      for (const name of ["total", "label", "quote"]) await tab.clickOn(name);
      await expect.poll(async () => (await tab.marks()).map(({ number }) => number)).toEqual(["1", "2", "3"]);
      await tab.tellAll({ type: "mark-kind", number: 2, kind: "improvement" });
      await tab.tellAll({ type: "mark-kind", number: 3, kind: "question" });
      await tab.moveTo("save");
      await expect.poll(async () => (await tab.look())?.label).toBe("button · Save order");
      await expect.poll(async () => (await tab.marks()).every(({ moving }) => moving === 0)).toBe(true);
      const path = `${SHOTS}${look}-${scale}x.png`;
      await tab.page.screenshot({ path, clip: { x: 0, y: 0, width: 620, height: 800 } });
    }
    await browser.close();
  }
});
