/** Pictures: what is painted over, how large they are, and when the browser refuses one. */

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Box } from "@exploroo/protocol";
import { expect, type Page } from "@playwright/test";
import { cropAround } from "../src/worker/look.js";
import { startSession, test } from "./browser.js";
import { pixelsAt } from "./pixels.js";

const INK = [26, 27, 31];
const GREEN = [0, 255, 0];
const MAGENTA = [255, 0, 255];
const shot = (name: string) => fileURLToPath(new URL(`./.out/shots/${name}.png`, import.meta.url));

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
  const allowed = await hub.need({ kind: "picture" });
  expect(allowed, "reason" in allowed ? allowed.reason : "").toMatchObject({ kind: "picture" });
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

test("[CTX-3.a] a remark of before is never given the picture of now, and keeps its own through a stopped worker", async ({
  started,
}) => {
  const { hub, app, sites } = started;
  const panel = await startSession(started);
  await panel.getByRole("textbox").fill("about the shop");
  await panel.keyboard.press("Enter");
  const { id } = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  const first = await hub.need({ kind: "picture", remarkId: id });
  if (first.type !== "evidence" || first.kind !== "picture") throw new Error(JSON.stringify(first));
  await app.waitForTimeout(500);
  await app.goto(`${sites.a}/inner.html`);
  const before = hub.connections;
  await started.stopWorker();
  await expect.poll(() => hub.connections).toBe(before + 1);
  const again = await hub.need({ kind: "picture", remarkId: id });
  expect(again).toMatchObject({ kind: "picture", width: first.width, height: first.height });
  if (again.type !== "evidence" || again.kind !== "picture") return;
  await writeFile(shot("picture-after-stop"), again.data, "base64");
  const difference = await app.evaluate(
    async (pictures) => {
      const [one, two] = await Promise.all(
        pictures.map(async (data) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
          const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d");
          canvas?.drawImage(image, 0, 0);
          return canvas?.getImageData(0, 0, image.width, image.height).data ?? [];
        }),
      );
      let far = 0;
      for (let at = 0; at < (one?.length ?? 0); at += 1)
        if (Math.abs((one?.[at] ?? 0) - (two?.[at] ?? 0)) > 60) far += 1;
      return far / (one?.length || 1);
    },
    [first.data, again.data],
  );
  expect(difference).toBeLessThan(0.005);
  expect(await hub.need({ kind: "picture", remarkId: "never-pictured" })).toMatchObject({
    kind: "missing",
    reason: expect.stringContaining("no picture of that remark"),
  });
});

test("[CTX-1.a][CTX-3.a] with two windows, a remark is about the page beside its own panel", async ({
  started,
}) => {
  const { hub, app, context, cdp, sites } = started;
  const panel = await startSession(started);
  const opened = context.waitForEvent("page");
  await cdp.send("Target.createTarget", { url: `${sites.a}/inner.html`, newWindow: true });
  const other = await opened;
  await other.waitForLoadState();
  const beside = await started.openPanel(other);
  await beside.getByRole("button", { name: "Allow this page" }).click();
  await expect(beside.getByRole("textbox")).toBeEnabled();
  for (const [index, one] of [
    { panel, page: app, name: "shop.html" },
    { panel: beside, page: other, name: "inner.html" },
    { panel, page: app, name: "shop.html" },
  ].entries()) {
    await one.panel.getByRole("textbox").fill(`remark ${index}`);
    await one.panel.getByRole("textbox").press("Enter");
    const end = await hub.wait(
      (m) => m.type === "remark" && m.phase === "end" && m.text === `remark ${index}` && m,
    );
    const begin = await hub.wait((m) => m.type === "remark" && m.phase === "begin" && m.id === end.id && m);
    expect(begin.place.address).toBe(`${sites.a}/${one.name}`);
    const at = hub.heard.indexOf(begin);
    const steps = hub.heard.slice(0, at).flatMap((m) => (m.type === "journey" ? m.steps : []));
    expect(steps.at(-1)?.place.address).toBe(`${sites.a}/${one.name}`);
    const picture = await hub.need({ kind: "picture", remarkId: end.id });
    if (picture.type !== "evidence" || picture.kind !== "picture") throw new Error(JSON.stringify(picture));
    await writeFile(shot(`window-${index}`), picture.data, "base64");
    // The shop has more to paint over than the other page.
    expect(picture.masked).toBe(one.name === "shop.html" ? 3 : 1);
  }
});

/** The points inside `box` where the red pen was, in CSS pixels. `from` is the part of the window the picture shows. */
const redIn = (page: Page, data: string, { box, from }: { box: Box; from: Box }) =>
  page.evaluate(
    async ([address, inside, shown]) => {
      const image = await createImageBitmap(await (await fetch(address)).blob());
      const canvas = new OffscreenCanvas(shown.width, shown.height).getContext("2d");
      canvas?.drawImage(image, 0, 0, shown.width, shown.height);
      const left = Math.round(inside.x - shown.x);
      const top = Math.round(inside.y - shown.y);
      const pixels = canvas?.getImageData(left, top, inside.width, inside.height).data ?? [];
      const points: [number, number][] = [];
      for (let at = 0; at < pixels.length; at += 4)
        if ((pixels[at] ?? 0) > 140 && (pixels[at + 1] ?? 0) < 110 && (pixels[at + 2] ?? 0) < 110)
          points.push([(at / 4) % inside.width, Math.floor(at / 4 / inside.width)]);
      return points;
    },
    [`data:image/png;base64,${data}`, box, from] as const,
  );

type Points = [number, number][];
/** How much of `some` has nothing of `others` within two pixels. */
const apart = (some: Points, others: Points) =>
  some.filter(([x, y]) => !others.some(([a, b]) => Math.hypot(a - x, b - y) <= 2)).length / some.length;

test("[CTX-3.c][SEC-5.b] a mark drawn again over a painted field lies where the page has drawn it", async ({
  started,
}) => {
  const { hub, app } = started;
  // Close neighbours on every side, so the page keeps ring and number nearer than usual.
  await app.evaluate(() => {
    const place = (id: string, style: object) =>
      Object.assign((document.getElementById(id) as HTMLElement).style, style);
    place("save", { left: "60px", top: "150px", width: "300px", height: "44px" });
    place("plain", { left: "60px", top: "246px", width: "300px" });
  });
  const panel = await startSession(started);
  await panel.getByRole("button", { name: "Point", exact: true }).click();
  await app.locator("#secret").click();
  await expect(panel.getByRole("button", { name: /Remove mark 1/ })).toBeVisible();
  await panel.getByRole("textbox").pressSequentially("this is wrong");
  await app.waitForTimeout(500);
  const before = (await app.screenshot()).toString("base64");
  await panel.keyboard.press("Enter");
  const end = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  const picture = await hub.need({ kind: "picture", remarkId: end.id });
  if (picture.type !== "evidence" || picture.kind !== "picture") throw new Error(JSON.stringify(picture));
  await writeFile(shot("mark-over-paint"), picture.data, "base64");
  const view = await app.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const [box] = hub.heard.flatMap((m) =>
    m.type === "remark" && m.phase === "mark" ? [m.mark.target.box] : [],
  );
  if (!box) throw new Error("No mark.");
  const onPage = await redIn(app, before, { box, from: { x: 0, y: 0, ...view } });
  const inPicture = await redIn(app, picture.data, { box, from: cropAround([box], view) });
  expect(onPage.length).toBeGreaterThan(100);
  expect(apart(inPicture, onPage)).toBeLessThan(0.05);
  expect(apart(onPage, inPicture)).toBeLessThan(0.05);
});

test("[CTX-3.a][TLK-1.d] the outline is not in the picture, also when the pointer is in a frame", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  await panel.getByRole("button", { name: "Point", exact: true }).click();
  const button = app.frameLocator("#own").getByRole("button");
  const area = await button.boundingBox();
  if (!area) throw new Error("No button.");
  await button.hover();
  await app.waitForTimeout(500);
  const blueIn = (data: string) =>
    app.evaluate(async (address) => {
      const image = await createImageBitmap(await (await fetch(address)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d");
      canvas?.drawImage(image, 0, 0);
      const { data: pixels } = canvas?.getImageData(0, 0, image.width, image.height) ?? { data: [] };
      let blue = 0;
      // The blue ink. The page has only pure blue-green and magenta.
      for (let at = 0; at < pixels.length; at += 4)
        if ((pixels[at] ?? 0) < 90 && (pixels[at + 1] ?? 0) < 110 && (pixels[at + 2] ?? 0) > 130) blue += 1;
      return blue;
    }, `data:image/png;base64,${data}`);
  const seen = async () => blueIn((await app.screenshot()).toString("base64"));
  expect(await seen()).toBeGreaterThan(100);
  const picture = await hub.need({ kind: "picture" });
  if (picture.type !== "evidence" || picture.kind !== "picture") throw new Error(JSON.stringify(picture));
  await writeFile(shot("picture-without-outline"), picture.data, "base64");
  // A few pixels of smoothed text look blue too.
  expect(await blueIn(picture.data)).toBeLessThan(20);
  expect(await seen()).toBeGreaterThan(100);
});

test("[CTX-3.a][TLK-1.d] Exploroo's sign is not in the picture, and is back on the page after it", async ({
  started,
}) => {
  const { hub, app, sites } = started;
  await app.goto(`${sites.a}/inner.html`);
  await startSession(started);
  await app.evaluate(() => {
    document.body.replaceChildren();
    document.documentElement.style.background = "rgb(255, 0, 255)";
    document.body.style.background = "rgb(255, 0, 255)";
  });
  hub.tell("thinking");
  await app.waitForTimeout(400);
  const colours = (data: string) =>
    app.evaluate(async (address) => {
      const image = await createImageBitmap(await (await fetch(address)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d");
      canvas?.drawImage(image, 0, 0);
      const pixels = canvas?.getImageData(0, 0, image.width, image.height).data ?? [];
      let other = 0;
      for (let at = 0; at < pixels.length; at += 4)
        if (pixels[at] !== 255 || pixels[at + 1] !== 0 || pixels[at + 2] !== 255) other += 1;
      return other;
    }, `data:image/png;base64,${data}`);
  const seen = async () => colours((await app.screenshot()).toString("base64"));
  expect(await seen()).toBeGreaterThan(200);
  const picture = await hub.need({ kind: "picture" });
  if (picture.type !== "evidence" || picture.kind !== "picture") throw new Error(JSON.stringify(picture));
  await writeFile(shot("picture-without-sign"), picture.data, "base64");
  expect(await colours(picture.data)).toBe(0);
  expect(await seen()).toBeGreaterThan(200);
});
