/** The pictures on a sharp screen: as sharp where they are kept, small for the AI, and yours to open and download. */
import { readFile } from "node:fs/promises";
import type { Locator } from "@playwright/test";
import { sizeAndRed } from "./kit/picture.js";
import { expect, test } from "./kit/test.js";

const RATIO = 2;

/** The width that a PNG says it has, in its first chunk. */
const widthOf = (png: Buffer) => png.readUInt32BE(16);

const naturalWidth = (image: Locator) => image.evaluate((one) => (one as HTMLImageElement).naturalWidth);

test.describe("a sharp screen", () => {
  test.use({
    setup: { args: ["--window-size=1800,1000", `--force-device-scale-factor=${RATIO}`] },
  });

  test("[CTX-3.c][CTX-3.d][CTX-3.e] a picture is as sharp as the screen, opens and downloads, and the AI gets a small one", async ({
    desk,
  }) => {
    const { home } = desk;
    await home.play([
      { when: ".", moves: [{ tool: "get_screenshot", input: { remarkId: "" } }, { draft: {} }] },
    ]);
    const tester = await desk.start("new-order.html");
    const view = await tester.app.evaluate(() => ({ ratio: devicePixelRatio, width: innerWidth }));
    expect(view.ratio).toBe(RATIO);
    const sharp = view.width * RATIO;
    expect(sharp).toBeGreaterThan(1000);
    await tester.say("The whole page");
    const card = tester.cards.first();
    await expect(card.getByText("1 picture")).toBeVisible();

    const asked = home.noted("answer").find(({ tool }) => tool === "get_screenshot");
    expect((await sizeAndRed(tester.app, asked?.picture)).long).toBe(1000);

    const [onDisk] = home.files("data/pending/evidence").filter(({ path }) => /-\d+x\d+\.png$/.test(path));
    expect(widthOf(onDisk?.bytes ?? Buffer.alloc(24))).toBe(sharp);

    const thumbnail = card.getByRole("button", { name: /^Picture 1 of 1/ });
    await thumbnail.click();
    const shown = card.getByRole("figure").getByRole("img");
    await expect.poll(() => naturalWidth(shown)).toBe(sharp);

    const [downloaded] = await Promise.all([
      tester.panel.waitForEvent("download"),
      card.getByRole("link", { name: "Download" }).click(),
    ]);
    expect(widthOf(await readFile(await downloaded.path()))).toBe(sharp);

    const [full] = await Promise.all([
      tester.app.context().waitForEvent("page"),
      card.getByRole("link", { name: "Open full size" }).click(),
    ]);
    await expect.poll(() => full.evaluate(() => document.images[0]?.naturalWidth)).toBe(sharp);
    await full.close();
    await tester.app.bringToFront();

    const title = (await card.getByRole("heading", { level: 2 }).textContent()) ?? "";
    await tester.approve(title);
    await tester.logged(title);
    const beside = home.files("issues").find(({ path }) => path.endsWith(".png"));
    expect(widthOf(beside?.bytes ?? Buffer.alloc(24))).toBe(sharp);
    // Logged to a file, so the picture lies beside it and still opens here.
    const logged = tester.panel.locator("section", {
      has: tester.panel.getByRole("heading", { name: "Logged" }),
    });
    const small = logged.getByRole("button", { name: /^Picture 1 of 1/ });
    await small.click();
    await expect.poll(() => naturalWidth(logged.getByRole("figure").getByRole("img"))).toBe(sharp);
    await logged.getByRole("button", { name: /^Close: Picture 1 of 1/ }).click();
    await expect(logged.getByRole("figure")).toHaveCount(0);
    await expect(small).toBeFocused();
  });
});
