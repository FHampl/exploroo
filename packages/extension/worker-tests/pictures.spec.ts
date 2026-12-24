/** Pictures: what is painted over, how large they are, and when the browser refuses one. */
import { writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { cropAround } from "../src/worker/look.js";
import { startSession, test } from "./browser.js";
import { pixelsAt } from "./pixels.js";

const INK = [26, 27, 31];
const GREEN = [0, 255, 0];
const MAGENTA = [255, 0, 255];
const shot = (name: string) => new URL(`./.out/shots/${name}.png`, import.meta.url).pathname;

test("[SEC-5.b][CTX-3.c][TLK-1.d] secret fields and closed frames are painted over, marks stay on top", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  await panel.getByRole("button", { name: "Point", exact: true }).click();
  await app.locator("#total").click();
  await app.locator("#save").click();
  await app.locator("#secret").click();
  await app.frameLocator("#own").getByRole("button").click();
  await expect(panel.getByRole("button", { name: /Remove mark 4/ })).toBeVisible();
  expect(await app.evaluate("clicks")).toBe(0);
  await panel.screenshot({ path: shot("panel-marks") });
  await panel.getByRole("textbox").pressSequentially("this is wrong");
  await panel.keyboard.press("Enter");
  const end = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  const marks = hub.heard.flatMap((m) => (m.type === "remark" && m.phase === "mark" ? [m.mark] : []));
  expect(marks.map(({ number }) => number)).toEqual([1, 2, 3, 4]);
  // The button inside the frame, in the coordinates of the window.
  expect(marks[3]?.target.box).toMatchObject({ x: 440, y: 340 });

  const picture = await hub.need({ kind: "picture", remarkId: end.id });
  if (picture.type !== "evidence" || picture.kind !== "picture") throw new Error(JSON.stringify(picture));
  await writeFile(shot("picture"), picture.data, "base64");
  expect(Math.max(picture.width, picture.height)).toBeLessThanOrEqual(1000);
  expect(picture.masked).toBe(3);
  expect(picture.thumbnail).toMatch(/^data:image\/jpeg;base64,/);

  const view = await app.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const area = cropAround(
    marks.map(({ target }) => target.box),
    view,
  );
  const crop = { left: area.x, top: area.y, scale: picture.width / area.width };
  const at = (x: number, y: number): [number, number] => [
    Math.round((x - crop.left) * crop.scale),
    Math.round((y - crop.top) * crop.scale),
  ];
  const seen = await pixelsAt(app, picture.data, {
    secret: at(280, 220),
    secretText: at(70, 221),
    foreign: at(660, 200),
    foreignSecret: at(500, 96),
    ownSecret: at(560, 296),
    own: at(660, 400),
  });
  expect(seen).toEqual({
    secret: INK,
    secretText: INK,
    foreign: INK,
    foreignSecret: INK,
    ownSecret: INK,
    own: MAGENTA,
  });
  expect(Object.values(seen)).not.toContainEqual(GREEN);

  const density = await app.evaluate(() => devicePixelRatio);
  const close = await hub.need({ kind: "picture", remarkId: end.id, markNumber: 2 });
  expect(close).toMatchObject({ kind: "picture", width: Math.min(1000, 620 * density) });
  const outline = await hub.need({ kind: "outline" });
  expect(outline).toMatchObject({
    kind: "outline",
    outline: expect.arrayContaining([expect.stringContaining("Total")]),
  });
});

test("[SEC-1.a] on another site a picture is refused until the icon is pressed once", async ({ started }) => {
  const { hub, app, sites } = started;
  hub.sites = [new URL(sites.b).origin];
  await startSession(started);
  expect(await hub.need({ kind: "picture" })).toMatchObject({ kind: "picture" });
  await app.goto(`${sites.b}/inner.html`);
  await hub.wait((m) => m.type === "journey" && m.steps.some(({ place }) => place.origin === sites.b));
  expect(await hub.need({ kind: "picture" })).toMatchObject({
    kind: "missing",
    reason: expect.stringContaining("Press the Exploroo icon"),
  });
  await started.openPanel();
  await expect
    .poll(async () => (await hub.need({ kind: "picture" })) as object)
    .toMatchObject({ kind: "picture" });
});

test("[SEC-1.a] no picture is taken of another tab", async ({ started }) => {
  const { hub, context, sites } = started;
  await startSession(started);
  const other = await context.newPage();
  await other.goto(`${sites.b}/inner.html`);
  await other.bringToFront();
  expect(await hub.need({ kind: "picture" })).toMatchObject({ kind: "missing" });
});
