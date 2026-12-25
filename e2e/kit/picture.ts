/** Looks at a stored picture: is a field in it covered by the bar that hides what nobody may see? */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

const tokens = new URL("../../packages/extension/src/design/tokens.css", import.meta.url);
const INK = /--ink:\s*#([0-9a-f]{6})/i.exec(readFileSync(tokens, "utf8"))?.[1] ?? "";

const LONG = 100;
const HIGH = 12;

/** Decodes the picture in a page and finds a block of pure ink, at least `LONG` by `HIGH` pixels. */
export async function hasBar(page: Page, picture: Buffer | undefined): Promise<boolean> {
  if (!picture) throw new Error("There is no picture.");
  const input = { data: picture.toString("base64"), ink: Number.parseInt(INK, 16), long: LONG, high: HIGH };
  return page.evaluate(async ({ data, ink, long, high }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
    if (!pen) return false;
    pen.drawImage(image, 0, 0);
    const longestIn = (y: number) => {
      const { data: dots } = pen.getImageData(0, y, image.width, 1);
      let [run, longest] = [0, 0];
      for (let at = 0; at < dots.length; at += 4) {
        const colour = ((dots[at] ?? 0) << 16) | ((dots[at + 1] ?? 0) << 8) | (dots[at + 2] ?? 0);
        run = colour === ink ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      return longest;
    };
    const rows = Array.from({ length: image.height }, (_, y) => longestIn(y) >= long);
    return rows.some((_, y) => y + high <= rows.length && rows.slice(y, y + high).every(Boolean));
  }, input);
}

/** The longer side of a picture that an AI was given, and how many of its dots are as red as the pen of the marks. */
export async function sizeAndRed(
  page: Page,
  picture: { format: string; data: string } | undefined,
): Promise<{ long: number; red: number }> {
  if (!picture) throw new Error("The AI got no picture.");
  return page.evaluate(async ({ format, data }) => {
    const image = new Image();
    image.src = `data:${format};base64,${data}`;
    await image.decode();
    const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
    if (!pen) throw new Error("This page cannot look at pictures.");
    pen.drawImage(image, 0, 0);
    const { data: dots } = pen.getImageData(0, 0, image.width, image.height);
    let red = 0;
    for (let at = 0; at < dots.length; at += 4) {
      const [r = 0, g = 0, b = 0] = dots.subarray(at, at + 3);
      if (r > 150 && g < 90 && b < 80) red += 1;
    }
    return { long: Math.max(image.width, image.height), red };
  }, picture);
}
