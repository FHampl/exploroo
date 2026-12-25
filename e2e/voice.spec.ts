/** Talking, from a microphone that plays recorded speech to a draft and a spoken reply. Nothing here makes a sound. */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Home, Json } from "./kit/home.js";
import { baseSettings } from "./kit/settings.js";
import { Surface } from "./kit/surface.js";
import { expect, hubTest, test } from "./kit/test.js";
import type { Tester } from "./kit/tester.js";
import { HAS_VOICE, linkVoice, microphone, piecesOf } from "./kit/voice.js";

const FOLDER = fileURLToPath(new URL("../.artifacts/e2e/", import.meta.url));
mkdirSync(FOLDER, { recursive: true });
const args = microphone(`${FOLDER}total.wav`, "Samantha-1");

/** The engine loads its model after the start, and only then hears. */
async function ready(home: Home, tester: Tester): Promise<void> {
  expect(home.files("data/logs").length).toBeGreaterThan(0);
  await expect(tester.panel.getByRole("button", { name: "Install the voice" })).toHaveCount(0);
  await expect(tester.panel.getByText(/Voice needs/)).toHaveCount(0);
}

test.describe("in the browser", () => {
  test.skip(!HAS_VOICE, "The voice pack is not here. See e2e/kit/voice.ts.");
  test.use({ setup: { args } });
  test.beforeEach(({ desk }) => linkVoice(desk.home));

  test("[TLK-1.a][TLK-1.c][TLK-2.a][TLK-3.b][TLK-4.a] hold to talk and click: words appear, the mark sits in them, the reply is spoken", async ({
    desk,
  }) => {
    const { home } = desk;
    await home.play([{ when: "total", moves: [{ draft: {} }, { say: "They differ by the delivery fee." }] }]);
    const tester = await desk.start("new-order.html");
    await ready(home, tester);
    const talk = tester.button("Start listening");
    await talk.hover();
    await tester.panel.mouse.down();
    await expect(tester.panel.getByRole("banner").getByText("listening", { exact: true })).toBeVisible();
    await tester.app.locator("#total").click();
    await expect(tester.panel.getByText(/does not match/i).first()).toBeVisible();
    await expect(tester.panel.getByText(/the quote/i).first()).toBeVisible();
    await tester.panel.mouse.up();
    await expect(tester.cards.first()).toBeVisible();
    await expect(tester.panel.getByText("Exploroo, said aloud").first()).toBeVisible();
    const { text = "" } = home.noted("prompt").at(-1) ?? {};
    expect(text).toMatch(/The person: This (\[1\] total|total \[1\]) does not match the quote/i);
    expect(text).toContain("#total");
    // A typed remark in the same session gets a written answer.
    await tester.newRemark("Typed total");
    await expect(tester.panel.getByText("Exploroo", { exact: true }).first()).toBeAttached();
    expect(home.files().some(({ bytes }) => bytes.includes("RIFF"))).toBe(false);
  });

  for (const [when, isEarly] of [
    ["was resting on before the talk", true],
    ["came to rest on as the talk began", false],
  ] as const) {
    test(`[TLK-4.b] without a click, a spoken this takes what the pointer ${when}`, async ({ desk }) => {
      const tester = await desk.start("new-order.html");
      await ready(desk.home, tester);
      const total = tester.app.locator("#total");
      if (isEarly) await total.hover();
      await tester.button("Start listening").hover();
      await tester.panel.mouse.down();
      await expect(tester.panel.getByRole("banner").getByText("listening", { exact: true })).toBeVisible();
      if (!isEarly) await total.hover();
      await expect(tester.panel.getByText(/the quote/i).first()).toBeVisible();
      await tester.panel.mouse.up();
      await expect(tester.cards.first()).toBeVisible();
      const card = desk.home.noted("prompt").at(-1)?.text.split("\nRemark ").at(-1);
      expect(card).toMatch(/The person: This \[1\] total does not match the quote/i);
      expect(card).toContain("#total");
    });
  }

  test("[TLK-1.a] Esc throws the spoken remark away", async ({ desk }) => {
    const tester = await desk.start("new-order.html");
    await ready(desk.home, tester);
    await tester.button("Start listening").hover();
    await tester.panel.mouse.down();
    await expect(tester.panel.getByText(/total/i).first()).toBeVisible();
    await tester.panel.keyboard.press("Escape");
    await tester.panel.mouse.up();
    await expect(tester.button("Start listening")).toBeVisible();
    await tester.say("Typed instead");
    await expect(tester.card("Seen: Typed instead")).toBeVisible();
    expect(desk.home.noted("prompt")).toHaveLength(1);
  });
});

/** Lets the hub reach its own sockets and nothing in the network. */
const NO_NETWORK = ["/usr/bin/sandbox-exec", "-p", "(version 1)(allow default)(deny network* (remote ip))"];

hubTest(
  "[TLK-3.a][TLK-2.a][TLK-2.b][TLK-2.c][SEC-2.a] with the network cut, sound becomes text, and talking stops a reply",
  async ({ home }) => {
    hubTest.skip(
      !HAS_VOICE || process.platform !== "darwin",
      "Needs the voice pack and the sandbox of macOS.",
    );
    const origin = "http://shop.test";
    await linkVoice(home);
    const settings: Json = { ...baseSettings(home), sites: [{ origin }] };
    await home.write(settings);
    const line = new Surface(home.folder, NO_NETWORK);
    const kinds = (type: string) => line.heard.filter((one) => (one as { type: string }).type === type);
    const place = { origin, address: `${origin}/`, title: "Orders" };
    const view = { width: 1200, height: 800, scale: 1 };
    const abilities = { console: false, network: false, picture: false, outline: false, microphone: true };
    line.send({ type: "hello", version: 1, surface: { kind: "browser", name: "Cut off", abilities } });
    line.send({ type: "session", action: "start", place, view });
    type State = { overview: { voice: { health: { ready: boolean } } } };
    await expect
      .poll(() => (kinds("state").at(-1) as State | undefined)?.overview.voice.health.ready)
      .toBe(true);
    const at = Date.now();
    line.send({ type: "remark", id: "spoken", phase: "begin", mode: "voice", at, place, view });
    for (const [sequence, samples] of piecesOf("Samantha-1").entries())
      line.send({ type: "remark", id: "spoken", phase: "audio", sequence, samples });
    line.send({ type: "remark", id: "spoken", phase: "end", at: at + 2500 });
    const replies = () => kinds("reply").map((one) => (one as { text: string }).text);
    await expect.poll(replies).toContain("This total does not match the quote.");
    await expect.poll(() => kinds("say").length).toBeGreaterThan(0);
    expect(home.noted("prompt").at(-1)?.text).toMatch(/total does not match the quote/i);
    const hushes = kinds("hush").length;
    line.send({ type: "remark", id: "next", phase: "begin", mode: "voice", at: Date.now(), place, view });
    await expect.poll(() => kinds("hush").length).toBeGreaterThan(hushes);
    line.send({ type: "remark", id: "next", phase: "cancel" });
    const said = kinds("say").length;
    line.send({ type: "remark", id: "typed", phase: "begin", mode: "text", at: Date.now(), place, view });
    line.send({ type: "remark", id: "typed", phase: "end", at: Date.now(), text: "Typed" });
    await expect.poll(() => home.noted("prompt").length).toBe(2);
    await expect.poll(() => kinds("draft").length).toBeGreaterThan(1);
    expect(kinds("say")).toHaveLength(said);
    line.leave();
  },
);
