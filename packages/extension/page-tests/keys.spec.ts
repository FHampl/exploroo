/** The keyboard: hold to talk, Escape, pointing without a mouse, and no key taken from the app when it is not ours. */
import { expect, POINTING, RUNNING, type Tab, test } from "./open.js";

const seenByApp = (tab: Tab) => tab.page.evaluate(() => (window as unknown as { seen: string[] }).seen);
const keysSaid = async (tab: Tab) => (await tab.said("key")).map(({ key }) => key);
const label = async (tab: Tab) => (await tab.look())?.label;

test("[TLK-1.a] holding Alt+T in the page talks, releasing sends, and the app sees neither", async ({
  open,
}) => {
  const tab = await open("app.html");
  await tab.at("customer").click();
  await expect.poll(() => tab.look()).toBeTruthy();
  await tab.page.keyboard.down("Alt");
  await tab.page.keyboard.down("KeyT");
  await tab.page.keyboard.down("KeyT");
  await expect.poll(() => keysSaid(tab)).toEqual(["talk-down"]);
  await tab.page.keyboard.up("KeyT");
  await tab.page.keyboard.up("Alt");
  await expect.poll(() => keysSaid(tab)).toEqual(["talk-down", "talk-up"]);
  const seen = await seenByApp(tab);
  expect(seen.filter((key) => key === "Alt")).toEqual(["Alt", "Alt"]);
  expect(seen).not.toContain("t");
  expect(seen).not.toContain("†");
  expect(await tab.at("customer").inputValue()).toBe("");
});

test("[TLK-1.a] losing the window while the key is held ends the talking", async ({ open }) => {
  const tab = await open("app.html");
  await tab.at("customer").click();
  await tab.page.keyboard.down("Alt");
  await tab.page.keyboard.down("KeyT");
  await expect.poll(() => keysSaid(tab)).toEqual(["talk-down"]);
  await tab.page.frameLocator("iframe").locator("[data-t=pax-name]").focus();
  await expect.poll(() => keysSaid(tab)).toEqual(["talk-down", "talk-up"]);
});

test("[TLK-1.a] Escape throws the remark away first, then the last mark, then pointing", async ({ open }) => {
  const tab = await open("app.html", { state: { ...POINTING, talking: true } });
  await tab.clickOn("total");
  await tab.clickOn("refresh");
  await expect.poll(async () => (await tab.marks()).map(({ number }) => number)).toEqual(["1", "2"]);
  await tab.page.keyboard.press("Escape");
  await tab.page.keyboard.press("Escape");
  await expect.poll(async () => (await tab.marks()).map(({ number }) => number)).toEqual(["1"]);
  await tab.page.keyboard.press("Escape");
  await expect.poll(async () => (await tab.marks()).length).toBe(0);
  await tab.page.keyboard.press("Escape");
  await expect.poll(async () => (await tab.look())?.outline).toBeNull();
  expect(await seenByApp(tab)).not.toContain("Escape");
  await tab.page.keyboard.press("Escape");
  await expect.poll(() => seenByApp(tab)).toContain("Escape");
});

test("[TLK-1.b] [DSN-1.b] pointing and marking work by keyboard alone", async ({ open }) => {
  const tab = await open("app.html", { state: POINTING });
  const { keyboard } = tab.page;
  await expect.poll(() => tab.look()).toBeTruthy();
  const press = async (key: string, expected: string) => {
    await keyboard.press(key);
    await expect.poll(() => label(tab)).toBe(expected);
  };
  await press("Tab", "link · New order");
  await press("Tab", "link · Leave");
  await press("Tab", "button · Refresh");
  await press("Shift+Tab", "link · Leave");
  await press("ArrowUp", "navigation · Main");
  await press("ArrowRight", "main · Orders");
  await press("ArrowDown", "heading · Orders");
  await press("ArrowRight", "button · Refresh");
  await keyboard.press("Enter");
  await expect.poll(async () => (await tab.marks()).map(({ number }) => number)).toEqual(["1"]);
  expect((await tab.said("mark"))[0]).toMatchObject({ how: "picked", target: { testId: "refresh" } });
  expect((await seenByApp(tab)).filter((key) => !["Shift"].includes(key))).toEqual([]);
  // Steps are sent together after a moment, and this test can be quicker.
  await expect.poll(() => tab.steps()).toEqual(["open Orders"]);
});

test("[DSN-1.b] the keyboard finds its way into a frame and back", async ({ open }) => {
  const tab = await open("app.html", { state: POINTING });
  const { keyboard } = tab.page;
  await expect.poll(async () => (await tab.looks()).length).toBe(2);
  await tab.moveTo("group");
  const outlined = async () => (await tab.looks()).map(({ look }) => look.label).filter(Boolean);
  await keyboard.press("Tab");
  await expect.poll(outlined).toEqual(["iframe · Passenger details"]);
  await keyboard.press("ArrowDown");
  await keyboard.press("Tab");
  await expect.poll(outlined).toEqual(["textbox · Full name"]);
  await keyboard.press("Shift+Tab");
  await keyboard.press("Shift+Tab");
  await expect.poll(outlined).not.toEqual(["textbox · Full name"]);
});

test("[TLK-1.d] keys and clicks reach the app when it is not pointing", async ({ open }) => {
  const tab = await open("app.html", { state: RUNNING });
  await expect.poll(() => tab.look()).toBeTruthy();
  await tab.at("customer").click();
  await tab.page.keyboard.press("Enter");
  await tab.page.keyboard.press("Escape");
  await tab.page.keyboard.press("Tab");
  expect(await seenByApp(tab)).toEqual(
    expect.arrayContaining(["pointerdown", "click", "Enter", "Escape", "Tab"]),
  );
});
