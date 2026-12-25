/** How soon the hub has the picture of a marked remark, and whether the AI got it. Counted over ten remarks. */
import type { Worker } from "@playwright/test";
import { Browser } from "../../../../e2e/kit/browser.js";
import type { Desk } from "../../../../e2e/kit/desk.js";
import { expect, test } from "../../../../e2e/kit/test.js";
import { Tester } from "../../../../e2e/kit/tester.js";
import { HAS_VOICE, linkVoice, microphone } from "../../../../e2e/kit/voice.js";

/** The hub waits this long for the picture before it asks the AI (`remarks.ts` in the core). */
const SOON_MS = 700;
const REMARKS = 10;

type Event = { at: number; what: string; id?: string };

/** Notes what goes to the hub and what the browser is asked for. The product has no hands in it. */
async function listen(worker: Worker): Promise<void> {
  await worker.evaluate(() => {
    const events: { at: number; what: string; id?: string | undefined }[] = [];
    Object.assign(globalThis, { events });
    const note = (what: string, id?: string) => events.push({ at: Date.now(), what, id });
    const connect = chrome.runtime.connectNative.bind(chrome.runtime);
    chrome.runtime.connectNative = (name) => {
      const port = connect(name);
      const post = port.postMessage.bind(port);
      port.postMessage = (message: { type: string; phase?: string; kind?: string; id?: string }) => {
        const { type, phase, kind } = message;
        note(
          [type, phase ?? kind].filter(Boolean).join(" "),
          (message as { remarkId?: string }).remarkId ?? message.id,
        );
        post(message);
      };
      port.onMessage.addListener((message: { type: string; kind?: string; remarkId?: string }) => {
        if (message.type === "need") note(`need ${message.kind}`, message.remarkId);
      });
      return port;
    };
    const capture = chrome.tabs.captureVisibleTab.bind(chrome.tabs) as (
      ...args: unknown[]
    ) => Promise<string>;
    chrome.tabs.captureVisibleTab = (async (...args: unknown[]) => {
      note("capture");
      const picture = await capture(...args);
      note("captured");
      return picture;
    }) as unknown as typeof chrome.tabs.captureVisibleTab;
    const tell = chrome.tabs.sendMessage.bind(chrome.tabs) as (...args: unknown[]) => Promise<unknown>;
    chrome.tabs.sendMessage = (async (
      tab: number,
      message: { type: string; shown?: boolean },
      ...more: unknown[]
    ) => {
      const name = `${message.type}${message.shown ?? ""}`;
      if (["measure", "sign"].includes(message.type)) note(name);
      const answer = await tell(tab, message, ...more);
      if (["measure", "sign"].includes(message.type)) note(`${name} answered`);
      return answer;
    }) as unknown as typeof chrome.tabs.sendMessage;
    const convert = OffscreenCanvas.prototype.convertToBlob;
    OffscreenCanvas.prototype.convertToBlob = async function (options) {
      note(`encode ${options?.type} ${this.width}`);
      const blob = await convert.call(this, options);
      note(`encoded ${options?.type} ${this.width}`);
      return blob;
    };
  });
}

async function open(desk: Desk, page: string, args: string[] = []) {
  const browser = await Browser.start(desk.profile, { args });
  const [worker] = browser.context.serviceWorkers();
  if (!worker) throw new Error("There is no worker.");
  await listen(worker);
  const app = await browser.page();
  await app.goto(`${desk.demo.shop}/${page}`);
  const tester = new Tester(app, await browser.openPanel(app));
  await tester.startSession();
  const events = () => worker.evaluate(() => (globalThis as unknown as { events: Event[] }).events);
  return { browser, tester, events };
}

/** From the hub's question to the answer, for each remark. It asks at once after typing, and after speech when it has the words. */
function waits(events: Event[]): number[] {
  const ends = events.filter(({ what }) => what === "remark end");
  return ends.map((end) => {
    const need = events.find(({ what, id }) => what === "need picture" && id === end.id);
    const came = events.find(({ what, id }) => what === "evidence picture" && id === end.id);
    return need && came ? came.at - need.at : Number.POSITIVE_INFINITY;
  });
}

function report(name: string, events: Event[], withPicture: number): void {
  const times = waits(events);
  const description = `${name}: pictures for the AI ${withPicture}/${times.length}, ms after the question: ${times.join(" ")}`;
  test.info().annotations.push({ type: "soon", description });
  if (process.env.TIMES)
    process.stdout.write(`${description}\n${process.env.TIMES === "all" ? timeline(events) : ""}`);
}

const timeline = (events: Event[]) =>
  events
    .map(
      ({ at, what }, index) =>
        `${at - (events[0]?.at ?? 0)} +${at - (events[index - 1]?.at ?? at)} ${what}\n`,
    )
    .join("");

for (const marks of [1, 2])
  test(`[CTX-3.a][SPD-1.a] typed with ${marks} mark${marks > 1 ? "s" : ""}, the AI has the picture at once`, async ({
    desk,
  }) => {
    test.setTimeout(240_000);
    await desk.home.play([{ when: "", moves: [{ say: "Noted." }] }]);
    const { browser, tester, events } = await open(desk, "new-order.html");
    for (let count = 1; count <= REMARKS; count++) {
      await tester.setPointing(true);
      await tester.pick("#total", 1);
      if (marks > 1) await tester.pick("h1", 2);
      await tester.field.pressSequentially(`is wrong ${count}`, { delay: 60 });
      await tester.field.press("Enter");
      await expect.poll(() => desk.home.noted("prompt").length, { timeout: 30_000 }).toBe(count);
      await tester.app.waitForTimeout(300);
    }
    const got = desk.home.noted("prompt").filter(({ picture }) => picture).length;
    const all = await events();
    report(`typed, ${marks} marks`, all, got);
    await browser.close();
    expect(waits(all).filter((ms) => ms <= SOON_MS).length).toBeGreaterThanOrEqual(REMARKS * 0.9);
    expect(got).toBeGreaterThanOrEqual(REMARKS * 0.9);
  });

test("[CTX-3.a][SPD-1.a] spoken with a click, the AI has the picture at once", async ({ desk }, info) => {
  test.skip(!HAS_VOICE, "The voice pack is not here. See e2e/kit/voice.ts.");
  test.setTimeout(300_000);
  await linkVoice(desk.home);
  await desk.home.play([{ when: "", moves: [{ say: "Noted." }] }]);
  const args = microphone(info.outputPath("said.wav"), "Samantha-1").map((one) => one.replace("%noloop", ""));
  const { browser, tester, events } = await open(desk, "new-order.html", args);
  await expect(tester.panel.getByText(/Voice needs/)).toHaveCount(0);
  await tester.app.waitForTimeout(6000);
  for (let count = 1; count <= REMARKS; count++) {
    await tester.button("Hold to talk").hover();
    await tester.panel.mouse.down();
    await expect(tester.panel.getByRole("banner").getByText("listening", { exact: true })).toBeVisible();
    await tester.app.waitForTimeout(1000);
    await tester.app.locator("#total").click();
    await tester.app.waitForTimeout(2000);
    await tester.panel.mouse.up();
    await expect
      .poll(() => desk.home.noted("prompt").length, { timeout: 60_000 })
      .toBeGreaterThanOrEqual(count);
    await tester.app.waitForTimeout(500);
  }
  const prompts = desk.home.noted("prompt");
  const got = prompts.filter(({ picture }) => picture).length;
  const all = await events();
  report("spoken", all, got);
  await browser.close();
  expect(waits(all).filter((ms) => ms <= SOON_MS).length).toBeGreaterThanOrEqual(REMARKS * 0.9);
  expect(got).toBeGreaterThanOrEqual(prompts.length * 0.9);
});

test("[CTX-3.a][ISS-2.a] a draft comes with its picture, so the card does not say that something changed", async ({
  desk,
}) => {
  test.setTimeout(240_000);
  // An AI thinks for longer than the hub needs to store a picture. The scripted one answers when it is let.
  const rules = Array.from({ length: REMARKS }, (_, index) => ({
    when: `odd ${index + 1}.`,
    moves: [{ until: `go-${index + 1}` }, { draft: {} }],
  }));
  await desk.home.play(rules);
  const tester = await desk.start("new-order.html");
  let changed = 0;
  for (let count = 1; count <= REMARKS; count++) {
    if (count % 2 === 0) {
      await tester.setPointing(true);
      await tester.pick("#total", 1);
    }
    await tester.field.pressSequentially(`odd ${count}.`, { delay: 60 });
    await tester.field.press("Enter");
    await expect.poll(() => desk.home.noted("prompt").length, { timeout: 30_000 }).toBe(count);
    await tester.app.waitForTimeout(300);
    await desk.home.let(`go-${count}`);
    await tester.openOnly();
    await expect(tester.cards.getByText("1 picture", { exact: true })).toBeVisible();
    await tester.app.waitForTimeout(400);
    changed += await tester.panel.getByText("Changed just now:").count();
    await tester.cards.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(tester.cards).toHaveCount(0);
  }
  test.info().annotations.push({ type: "changed", description: `${changed}/${REMARKS}` });
  expect(changed).toBeLessThanOrEqual(REMARKS * 0.1);
});
