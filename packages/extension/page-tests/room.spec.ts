/** Nothing of the layer may lie over what the person talks about, least of all in the picture for the AI. */
import { expect, middleOf, POINTING, type Tab, test } from "./open.js";
import { type Area, BLUE, countInk, RED } from "./pixels.js";

/** As wide as the page beside a panel. */
const WINDOW = { width: 896, height: 765 };
const TEXTS = [
  "title",
  "heading",
  "items-label",
  "items",
  "delivery-label",
  "delivery",
  "total-label",
  "total",
  "quote-label",
  "quote",
];
const CORNER = { x: 0, y: 720, width: 220, height: 80 };

/** The words themselves, without the empty rest of their line. */
const wordsOf = (tab: Tab, name: string): Promise<Area> =>
  tab.at(name).evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x: Math.floor(x), y: Math.floor(y), width: Math.ceil(width), height: Math.ceil(height) };
  });

async function pictures(tab: Tab, names: string[]): Promise<Map<string, string>> {
  const all = new Map<string, string>();
  for (const name of names) {
    const clip = await wordsOf(tab, name);
    all.set(name, (await tab.page.screenshot({ clip })).toString("base64"));
  }
  return all;
}

const overlaps = (a: Area, b: Area) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const marked of ["total", "delivery", "quote", "total-label", "under"])
  test(`[CTX-3.c] a picture shows the ring and number of "${marked}" and every other word untouched`, async ({
    open,
    browserWithLayer,
  }) => {
    const others = [...TEXTS, "bold", "italic", "under"].filter((name) => name !== marked);
    const tab = await open("summary.html", { before: (page) => page.setViewportSize(WINDOW) });
    const clean = await pictures(tab, others);
    await tab.start(POINTING);
    await tab.moveTo(marked);
    await tab.clickOn(marked);
    await expect.poll(async () => (await tab.marks())[0]).toMatchObject({ number: "1", moving: 0 });
    // The pointer still rests on it, as it does when a remark is spoken.
    expect((await tab.look())?.name).toBeTruthy();

    expect(await tab.ask({ type: "sign", shown: false })).toBe(true);
    const whole = { x: 0, y: 0, ...WINDOW };
    expect(await countInk(browserWithLayer.worker, tab.page, whole, BLUE)).toBe(0);
    const [mark] = await tab.marks();
    if (!mark) throw new Error("no mark");
    for (const part of [mark.stroke, mark.tag])
      expect(await countInk(browserWithLayer.worker, tab.page, part, RED)).toBeGreaterThan(100);
    const pictured = await pictures(tab, others);
    expect(others.filter((name) => pictured.get(name) !== clean.get(name))).toEqual([]);

    expect(await tab.ask({ type: "sign", shown: true })).toBe(true);
    expect(await countInk(browserWithLayer.worker, tab.page, whole, BLUE)).toBeGreaterThan(300);
  });

test("[TLK-1.b] while pointing, the name lies on no other words where there is room", async ({ open }) => {
  const tab = await open("summary.html", { state: POINTING, before: (page) => page.setViewportSize(WINDOW) });
  const words = new Map<string, Area>();
  for (const name of TEXTS) words.set(name, await wordsOf(tab, name));
  for (const pointed of TEXTS) {
    await tab.moveTo(pointed);
    await expect.poll(async () => (await tab.look())?.name).toBeTruthy();
    const label = (await tab.look())?.name;
    const covered = TEXTS.filter((name) => label && overlaps(label, words.get(name) ?? CORNER));
    expect(covered, `the name of ${pointed}`).toEqual([]);
    expect(label?.x).toBeGreaterThanOrEqual(0);
    expect((label?.x ?? 0) + (label?.width ?? 0)).toBeLessThanOrEqual(WINDOW.width);
  }
});

test("[TLK-1.b] in a full table the name never lies on the very thing it names", async ({ open }) => {
  const tab = await open("dashboard.html", { state: POINTING });
  for (const pointed of ["km-5", "stops-3", "status-4", "edit-3", "km-8"]) {
    await tab.moveTo(pointed);
    await expect.poll(async () => (await tab.look())?.name).toBeTruthy();
    const label = (await tab.look())?.name;
    expect(label && overlaps(label, await wordsOf(tab, pointed)), pointed).toBe(false);
  }
});

test("[TLK-1.b] a number keeps its side while the page scrolls", async ({ open }) => {
  const tab = await open("dashboard.html?rows=60", { state: POINTING });
  await tab.clickOn("km-6");
  await expect.poll(async () => (await tab.marks())[0]).toMatchObject({ number: "1", moving: 0 });
  const side = async () => {
    const [mark] = await tab.marks();
    return [(mark?.tag.x ?? 0) - (mark?.stroke.x ?? 0), (mark?.tag.y ?? 0) - (mark?.stroke.y ?? 0)];
  };
  const before = await side();
  for (const top of [20, 45, 70]) {
    await tab.page.locator(".scroll").evaluate((box, to) => {
      box.scrollTop = to;
    }, top);
    const cell = await middleOf(tab.at("km-6"));
    await expect
      .poll(async () => {
        const [mark] = await tab.marks();
        return Math.abs((mark?.stroke.y ?? 0) + (mark?.stroke.height ?? 0) / 2 - cell.y);
      })
      .toBeLessThan(4);
    const [x, y] = await side();
    expect(x).toBeCloseTo(before[0] ?? 0, 0);
    expect(y).toBeCloseTo(before[1] ?? 0, 0);
  }
});

test("[TLK-1.b] once the remark is sent and the pointer rests, outline and name go until it moves", async ({
  open,
}) => {
  const tab = await open("summary.html", { state: POINTING, before: (page) => page.setViewportSize(WINDOW) });
  await tab.clickOn("total");
  await expect.poll(async () => (await tab.marks())[0]?.number).toBe("1");
  expect((await tab.look())?.label).toBe("text · 1,284.00");
  await tab.change({ sign: { state: "thinking", waiting: 0 } });
  await expect.poll(async () => (await tab.look())?.outline).toBeNull();
  // The mark is the person's, and what lies under a resting pointer does not bring the outline back.
  expect(await tab.marks()).toHaveLength(1);
  await tab.page.evaluate(() => scrollBy(0, 1));
  await tab.change({ sign: { state: "waiting", waiting: 1 } });
  expect((await tab.look())?.outline).toBeNull();
  await tab.moveTo("quote");
  await expect.poll(async () => (await tab.look())?.label).toBe("text · 1,254.00");
});
