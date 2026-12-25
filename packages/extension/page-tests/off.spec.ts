/** A session that is off leaves nothing in the page, and one that is on always shows it. */
// biome-ignore-all lint/suspicious/noConsole: the page's console is what is tested

import { expect, launch, openTab, POINTING, RUNNING, type Tab, test } from "./open.js";

/** What the page itself can notice of the layer. */
const footprint = (tab: Tab) =>
  tab.page.evaluate(() => ({
    children: [...document.documentElement.children].map((element) => element.tagName),
    body: document.body.shadowRoot === null,
    console: Function.prototype.toString.call(console.error),
    names: Object.getOwnPropertyNames(window).filter((name) => /exploroo/i.test(name)),
  }));

const CLEAN = {
  children: ["HEAD", "BODY"],
  body: true,
  console: "function error() { [native code] }",
  names: [],
};

async function useTheApp(tab: Tab): Promise<void> {
  await tab.at("refresh").click();
  await tab.at("customer").fill("Acme");
  await tab.page.keyboard.press("Alt+KeyT");
  await tab.page.keyboard.press("Escape");
  await tab.at("route").click();
  await tab.page.evaluate(() => (window as unknown as { breakThings(): void }).breakThings());
  await tab.moveTo("total");
}

test("[SEC-1.a] without a session the page says it is there and not a word more", async ({ open }) => {
  const tab = await open("app.html", {});
  await useTheApp(tab);
  await expect.poll(() => tab.page.title()).toBe("Report 7");
  expect(new Set((await tab.heard()).map(({ message }) => message.type))).toEqual(new Set(["here"]));
  expect(await tab.looks()).toEqual([]);
  expect(await footprint(tab)).toEqual(CLEAN);
  const seen = await tab.page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen).toEqual(expect.arrayContaining(["click", "Escape", "Alt"]));
});

test("[SEC-1.a] ending the session takes everything away, and nothing is captured after it", async ({
  open,
}) => {
  const tab = await open("app.html", { state: { ...POINTING, talking: true } });
  await tab.clickOn("total");
  await expect.poll(async () => (await tab.marks()).length).toBe(1);
  await tab.stop();
  await expect.poll(() => tab.looks()).toEqual([]);
  const before = (await tab.heard()).length;
  await useTheApp(tab);
  expect(await footprint(tab)).toEqual(CLEAN);
  expect((await tab.heard()).length).toBe(before);
  expect(await tab.measure()).toBeUndefined();
  await expect.poll(() => tab.at("customer").inputValue()).toBe("Acme");
});

test("[SEC-1.a] [SPD-4.a] a session can start in an open page, end and start again", async ({ open }) => {
  const tab = await open("app.html", {});
  for (let round = 1; round <= 2; round += 1) {
    await tab.start(RUNNING);
    await expect.poll(async () => (await tab.look())?.isUp).toBe(true);
    await tab.page.evaluate((count) => console.error(`round ${count}`), round);
    const said = async () => (await tab.said("journey")).flatMap(({ trouble }) => trouble);
    await expect
      .poll(async () => (await said()).filter(({ message }) => message === `round ${round}`))
      .toHaveLength(1);
    await tab.stop();
    await expect.poll(() => tab.looks()).toEqual([]);
  }
  expect(await footprint(tab)).toEqual(CLEAN);
});

test("[SEC-1.a] a site the session does not cover stays off even when it is told it is on", async ({
  open,
}) => {
  const tab = await open("app.html", { state: { ...RUNNING, sites: ["http://elsewhere.test"] } });
  await useTheApp(tab);
  expect((await tab.heard()).filter(({ message }) => message.type !== "here")).toEqual([]);
  expect(await tab.looks()).toEqual([]);
});

test("[SPD-4.a] the page shows on, listening, thinking and waiting by shape and by word", async ({
  open,
}) => {
  const tab = await open("app.html");
  const shows = async (state: "on" | "listening" | "thinking" | "waiting", word: string) => {
    await tab.change({ sign: { state, waiting: 3 } });
    await expect.poll(async () => (await tab.look())?.sign).toBe(word);
  };
  await shows("on", "on");
  await shows("listening", "listening");
  await shows("thinking", "thinking");
  await shows("waiting", "waiting for you");
});

test("[CTX-3.c] for a picture the sign goes and the marks stay, and it returns with the newest state", async ({
  open,
}) => {
  const tab = await open("app.html", { state: POINTING });
  await tab.clickOn("total");
  await expect.poll(async () => (await tab.marks())[0]?.number).toBe("1");
  const corner = () => tab.page.screenshot({ clip: { x: 0, y: 740, width: 200, height: 60 } });
  const withSign = await corner();
  expect(await tab.ask({ type: "sign", shown: false })).toBe(true);
  await tab.change({ sign: { state: "thinking", waiting: 0 } });
  expect((await tab.look())?.sign).toBe("");
  expect(await tab.marks()).toHaveLength(1);
  const hidden = await corner();
  expect(hidden.equals(withSign)).toBe(false);
  expect(await tab.ask({ type: "sign", shown: true })).toBe(true);
  expect((await tab.look())?.sign).toBe("thinking");
  await tab.stop();
  await expect.poll(() => tab.looks()).toEqual([]);
  // The same corner without any layer.
  expect(hidden.equals(await corner())).toBe(true);
  expect(await tab.ask({ type: "sign", shown: false })).toBe(true);
});

test("[SEC-1.a] a page from the back-forward cache asks again whether the session is still on", async ({
  open,
}) => {
  const tab = await open("app.html");
  await expect.poll(async () => (await tab.look())?.isUp).toBe(true);
  await tab.at("away").click();
  await tab.page.waitForURL("**/frame.html");
  await tab.stop();
  await tab.page.goBack();
  await expect.poll(() => tab.page.title()).toBe("Orders");
  await expect.poll(() => tab.looks()).toEqual([]);
});

test("[SEC-1.a] an answer that was under way when the session ended does not start it again", async ({
  open,
}) => {
  const tab = await open("frame.html", {});
  await tab.start(POINTING);
  await tab.holdHere();
  await tab.page.reload();
  await expect.poll(() => tab.heldCount()).toBe(1);
  await tab.stop();
  await tab.release();
  // Two rounds to the page and back, so the late answer has arrived.
  for (let round = 0; round < 2; round += 1) expect((await tab.flush()).answer).toBe(true);
  await tab.at("pax-next").click();
  expect(await tab.looks()).toEqual([]);
  expect(await footprint(tab)).toEqual(CLEAN);
});

test("[SEC-1.a] when the extension is replaced, its old layer leaves a page nobody touches", async () => {
  // A browser of its own takes long to start on a busy machine. What is tested begins after that.
  test.slow();
  const browser = await launch();
  try {
    const tab = await openTab(browser, "app.html", { state: POINTING });
    await expect.poll(async () => (await tab.look())?.isUp, { timeout: 20_000 }).toBe(true);
    // Told only now, so nothing is left to send and only the layer's own look can notice.
    await expect.poll(() => tab.steps()).toEqual(["open Orders"]);
    await browser.worker.evaluate(() => chrome.runtime.reload()).catch(() => undefined);
    await expect.poll(async () => (await footprint(tab)).children).toEqual(CLEAN.children);
  } finally {
    await browser.close();
  }
});
