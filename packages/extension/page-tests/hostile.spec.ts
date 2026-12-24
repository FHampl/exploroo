/** Nineteen pages that fight the layer: marking still works, the page never sees it, and nothing can be read. */
import type { Page } from "@playwright/test";
import type { RunningState } from "../src/wire/to-page.js";
import type { Look } from "./harness/look.js";
import { type Browser, expect, middleOf, POINTING, type Tab, test } from "./open.js";
import { type Area, BLUE, countInk, RED } from "./pixels.js";

const ATTACKS =
  "none unset styles backdrop veil zindex dialog popover shadowpopover transform zoom prototypes overrides remover intervalremover tamper listeners synthetic swapbody everything".split(
    " ",
  );

/** Its word is in the layer and nowhere in the page, so a script that finds it has read the layer. */
const WAITING: RunningState = { ...POINTING, sign: { state: "waiting", waiting: 2 } };

const isNear = (a: number, b: number, most: number) => Math.abs(a - b) <= most;

function isAround(outline: Look["outline"] | undefined, box: Area): boolean {
  if (!outline) return false;
  return (
    isNear(outline.x, box.x - 5, 1.6) &&
    isNear(outline.y, box.y - 5, 1.6) &&
    isNear(outline.width, box.width + 10, 2.1)
  );
}

function isCentred(stroke: Area | undefined, box: Area): boolean {
  if (!stroke) return false;
  const middle = (area: Area) => [area.x + area.width / 2, area.y + area.height / 2] as const;
  const [x, y] = middle(stroke);
  const [wantedX, wantedY] = middle(box);
  return isNear(x, wantedX, 5) && isNear(y, wantedY, 5);
}

const boxOf = async (tab: Tab) => {
  const box = await tab.at("total").boundingBox();
  if (!box) throw new Error("the total is gone");
  return box;
};

/** A page that reopens a popover all the time wins a frame now and then, so a few looks are allowed. */
const inkShows = ({ worker }: Browser, page: Page, area: Area, ink: readonly [number, number, number]) =>
  expect.poll(() => countInk(worker, page, area, ink), { intervals: [50] });

/** Everything a script of the page can try to find `word` with. */
function findFromPage(word: string): string[] {
  const seen: string[] = [];
  const look = (where: string, text: unknown) => {
    if (String(text ?? "").includes(word)) seen.push(where);
  };
  const root = document.documentElement;
  look("getHTML", root.getHTML({ serializableShadowRoots: true }));
  for (const element of root.querySelectorAll("div:not([data-t] *)")) {
    if (element.parentNode === root) look("text", element.textContent);
    look("open root", element.shadowRoot?.textContent);
  }
  if ((window as unknown as { find(text: string): boolean }).find(word)) seen.push("window.find");
  document.execCommand("selectAll");
  look("selection", getSelection());
  getSelection()?.removeAllRanges();
  const spied = (window as unknown as { spied?: [string, unknown[]][] }).spied ?? [];
  for (const [name, values] of spied) look(`spied ${name}`, values.map(String).join());
  return seen;
}

for (const attack of ATTACKS) {
  test(`[SEC-6.a] [TLK-1.d] pointing and marking survive: ${attack}`, async ({ open, browserWithLayer }) => {
    const tab = await open(`hostile.html?attack=${attack}`, { state: WAITING });
    const { page } = tab;
    // The attacks that act late do so within 100 ms.
    await expect.poll(() => page.evaluate(() => performance.now() > 400)).toBe(true);

    await expect.poll(async () => (await tab.look())?.sign).toBe("waiting for you");
    const outlined = async () => {
      await tab.moveTo("total");
      const look = await tab.look();
      return look?.label === "text · 1,284.00" && isAround(look.outline, await boxOf(tab));
    };
    await expect.poll(outlined).toBe(true);
    const box = await boxOf(tab);
    const edge = { x: box.x - 7, y: box.y + 4, width: 5, height: Math.max(4, box.height - 8) };
    await inkShows(browserWithLayer, page, edge, BLUE).toBeGreaterThan(edge.height * 0.7);

    await tab.clickOn("total");
    await expect.poll(async () => (await tab.look())?.marks[0]?.number).toBe("1");
    await page.mouse.move(box.x + 420, box.y + 300);
    const [mark] = await tab.said("mark");
    expect(mark?.target).toMatchObject({ role: "text", name: "1,284.00", around: { label: "Order total" } });
    expect(await tab.said("mark")).toHaveLength(1);
    expect(await page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(0);
    const ring = { x: box.x - 22, y: box.y - 14, width: box.width + 44, height: box.height + 28 };
    await inkShows(browserWithLayer, page, ring, RED).toBeGreaterThan(120);

    await page.mouse.wheel(0, 60);
    await page.setViewportSize({ width: 1100, height: 760 });
    const follows = async () => isCentred((await tab.look())?.marks[0]?.stroke, await boxOf(tab));
    await expect.poll(follows).toBe(true);

    expect(await page.evaluate(findFromPage, "waiting for you")).toEqual([]);
    expect(await tab.refused()).toEqual([]);
    expect((await tab.said("key")).map(({ key }) => key)).toEqual([]);
  });
}

test("[SEC-6.a] a page that fights every frame does not take the main thread with it", async ({ open }) => {
  const tab = await open("hostile.html?attack=everything", { state: POINTING });
  const turns = await tab.page.evaluate(
    () =>
      new Promise<number>((done) => {
        let count = 0;
        const { port1, port2 } = new MessageChannel();
        const end = performance.now() + 300;
        port1.onmessage = () => {
          count += 1;
          if (performance.now() > end) done(count);
          else port2.postMessage(0);
        };
        port2.postMessage(0);
      }),
  );
  expect(turns).toBeGreaterThan(20);
});

test("[TLK-1.d] a layer that came late says so, because the page may have listened first", async ({
  open,
}) => {
  const tab = await open("hostile.html?attack=listeners&late=1", { state: POINTING });
  await tab.injectLate();
  await expect.poll(() => tab.said("here")).toMatchObject([{ late: true }]);
  await expect.poll(async () => (await tab.look())?.sign).toContain("Reload this page");
  const { x, y } = await middleOf(tab.at("total"));
  await tab.page.mouse.click(x, y);
  expect(await tab.said("mark")).toEqual([]);
});
