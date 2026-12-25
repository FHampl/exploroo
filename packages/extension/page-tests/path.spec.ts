/** The path and the trouble: what the person did and what broke, by name, in order and without a value. */
// biome-ignore-all lint/suspicious/noConsole: the page's console is what is tested
import { expect, RUNNING, type Tab, test } from "./open.js";

const troubles = async (tab: Tab) => (await tab.said("journey")).flatMap(({ trouble }) => trouble);

test("[CTX-2.a] [CTX-2.d] openings, clicks, changes, submits and routes are kept in order", async ({
  open,
}) => {
  const tab = await open("app.html");
  const { keyboard } = tab.page;
  await tab.at("refresh").click();
  await tab.at("customer").click();
  await keyboard.type("hush-value");
  await tab.at("rush").click();
  await tab.at("window").focus();
  await keyboard.type("E");
  await tab.at("note").click();
  await keyboard.type("hush");
  await tab.at("find").click();
  await keyboard.type("hush");
  await keyboard.press("Enter");
  await tab.page.getByRole("button", { name: "Search" }).click();
  await tab.at("route").click();
  await expect.poll(() => tab.page.title()).toBe("Report 7");
  await tab.at("new").click();
  await expect.poll(() => tab.steps()).toContain("navigate New order");
  expect(await tab.steps()).toEqual([
    "open Orders",
    "click button Refresh",
    "change textbox Customer",
    "change checkbox Rush order",
    "change combobox Window",
    "change textbox Note",
    "change textbox Find",
    "submit form Search orders",
    "click button Search",
    "click button Open report",
    "navigate Report 7",
    "click link New order",
    "navigate New order",
  ]);
  expect(JSON.stringify(await tab.heard())).not.toContain("hush");
});

test("[CTX-2.a] asked to, the page hands over the last click before it answers", async ({ open }) => {
  const tab = await open("app.html");
  await expect.poll(() => tab.steps()).toEqual(["open Orders"]);
  for (const name of ["refresh", "total", "refresh"]) {
    await tab.clickOn(name);
    const { answer, journeys } = await tab.flush();
    expect(answer).toBe(true);
    expect(journeys.every(({ isAnswered }) => isAnswered)).toBe(true);
    const { message } = journeys.at(-1) ?? {};
    const wanted = await tab.at(name).textContent();
    expect(message).toMatchObject({ steps: [{ kind: "click", target: { name: wanted?.trim() } }] });
  }
  // Nothing is held now, and nothing more is said.
  const before = (await tab.said("journey")).length;
  expect((await tab.flush()).answer).toBe(true);
  expect(await tab.said("journey")).toHaveLength(before);
  await tab.stop();
  expect((await tab.flush()).answer).toBe(true);
});

test("[CTX-2.a] what is already on its way is waited for too", async ({ open }) => {
  const tab = await open("app.html");
  await expect.poll(() => tab.steps()).toEqual(["open Orders"]);
  await tab.clickOn("refresh");
  const [first, second] = await Promise.all([tab.flush(), tab.flush()]);
  for (const { answer, journeys } of [first, second]) {
    expect(answer).toBe(true);
    expect(journeys.map(({ isAnswered }) => isAnswered)).toEqual([true, true]);
  }
});

test("[CTX-1.a] a new route is told with its address and title, without query and fragment", async ({
  open,
}) => {
  const tab = await open("app.html?token=hush#top");
  await expect.poll(async () => (await tab.said("here"))[0]?.place.address).toMatch(/\/app\.html$/);
  await tab.at("route").click();
  await expect
    .poll(async () => (await tab.said("moved")).at(-1)?.place)
    .toMatchObject({ address: expect.stringMatching(/\/reports\/7$/), title: "Report 7" });
});

test("[CTX-2.a] a route keeps its own title when something before it is just being sent", async ({
  open,
}) => {
  const tab = await open("app.html");
  await expect.poll(() => tab.steps()).toEqual(["open Orders"]);
  await tab.page.evaluate(() => {
    const go = (name: string) => {
      history.pushState({}, "", `/${name}`);
      setTimeout(() => {
        document.title = name;
      }, 60);
    };
    // The error starts the wait. The route comes shortly before its end, the title after it.
    console.error("first");
    setTimeout(go, 90, "late-title");
  });
  await expect.poll(() => tab.steps()).toEqual(["open Orders", "navigate late-title"]);
});

test("[CTX-2.a] two routes in quick succession keep each their own title", async ({ open }) => {
  const tab = await open("app.html");
  await expect.poll(() => tab.steps()).toEqual(["open Orders"]);
  await tab.page.evaluate(() => {
    const go = (address: string, title: string) => {
      history.pushState({}, "", address);
      setTimeout(() => {
        document.title = title;
      }, 5);
    };
    go("/list", "List");
    setTimeout(go, 30, "/list#/detail", "Detail");
    setTimeout(go, 60, "/other", "Other");
  });
  const expected = ["open Orders", "navigate List", "navigate Detail", "navigate Other"];
  await expect.poll(() => tab.steps()).toEqual(expected);
});

test("[CTX-2.a] a click that leaves the page is still told", async ({ open }) => {
  const tab = await open("app.html");
  await tab.at("away").click();
  await tab.page.waitForURL("**/frame.html");
  await expect.poll(() => tab.steps()).toEqual(["open Orders", "click link Leave", "open Passenger details"]);
});

test("[CTX-3.b] console errors, uncaught errors and rejections come with message, place and time", async ({
  open,
}) => {
  const tab = await open("app.html");
  await tab.page.evaluate(() => (window as unknown as { breakThings(): void }).breakThings());
  await expect.poll(async () => (await troubles(tab)).length).toBe(4);
  const all = await troubles(tab);
  const said = all.map(({ kind, message }) => `${kind}: ${message}`).sort();
  expect(said).toEqual([
    "console: Could not save order 7 {status: late, token: [masked]",
    "console: early trouble",
    expect.stringMatching(/^uncaught: Uncaught RangeError: total is not a number \(line \d+\)$/),
    "uncaught: unhandled rejection: TypeError: no reply",
  ]);
  const thrown = all.find(({ message }) => message.includes("RangeError"));
  expect(thrown?.address).toMatch(/\/app\.js$/);
  expect(Math.abs((thrown?.at ?? 0) - Date.now())).toBeLessThan(10_000);
});

test("[SEC-6.a] a page that forges reports gets data into the journal and nothing else", async ({ open }) => {
  const tab = await open("app.html");
  await expect.poll(() => troubles(tab)).toHaveLength(1);
  await tab.page.evaluate(() => {
    const send = (detail: unknown) => document.dispatchEvent(new CustomEvent("exploroo-trouble", { detail }));
    for (const detail of [
      "{",
      "[]",
      '{"kind":"approve","message":"x"}',
      '{"kind":"console"}',
      { kind: "console" },
    ])
      send(detail);
    for (let index = 0; index < 5000; index += 1)
      send(JSON.stringify({ kind: "console", message: `flood ${index}`, type: "mark", at: 1 }));
    dispatchEvent(new ErrorEvent("error", { message: "forged" }));
  });
  await expect.poll(async () => (await troubles(tab)).length).toBeGreaterThan(1);
  expect((await troubles(tab)).length).toBeLessThanOrEqual(1 + 50);
  expect(JSON.stringify(await troubles(tab))).not.toContain("forged");
  expect(await tab.refused()).toEqual([]);
  expect(await tab.said("mark")).toEqual([]);
});

test("[TLK-4.b] while talking, what the pointer rests on is told with the moment it got there", async ({
  open,
}) => {
  const tab = await open("app.html", { state: RUNNING });
  await tab.moveTo("total");
  await expect.poll(() => tab.look()).toBeTruthy();
  expect(await tab.said("rest")).toEqual([]);
  const began = Date.now();
  await tab.change({ talking: true });
  await tab.moveTo("customer");
  await expect.poll(async () => (await tab.said("rest")).at(-1)?.target.name).toBe("Customer");
  await tab.moveTo("refresh");
  await expect.poll(async () => (await tab.said("rest")).at(-1)?.target.name).toBe("Refresh");
  const rests = await tab.said("rest");
  for (const { at } of rests) expect(at).toBeGreaterThanOrEqual(began);
  await tab.change({ talking: false });
  await tab.moveTo("total");
  await expect.poll(async () => (await tab.look())?.outline).toBeNull();
  expect(await tab.said("rest")).toHaveLength(rests.length);
});
