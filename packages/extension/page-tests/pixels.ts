/** Reads a screenshot: how many of its pixels in a box have a given ink. Runs in the harness worker, which has a canvas. */
import type { Page, Worker } from "@playwright/test";

/** The tokens `--red-pen` and `--blue-ink`, as a camera would see them. */
export const RED = [180, 48, 31] as const;
export const BLUE = [28, 58, 169] as const;

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function countInk(
  worker: Worker,
  page: Page,
  { x, y, width, height }: Area,
  ink: readonly [number, number, number],
): Promise<number> {
  const clip = { x: Math.max(0, x), y: Math.max(0, y), width, height };
  const png = (await page.screenshot({ clip })).toString("base64");
  return worker.evaluate(
    async ([data, wanted]) => {
      const bytes = Uint8Array.from(atob(data), (one) => one.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes]));
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
      if (!context) return 0;
      context.drawImage(image, 0, 0);
      const { data: values } = context.getImageData(0, 0, image.width, image.height);
      let count = 0;
      for (let at = 0; at < values.length; at += 4) {
        const away = wanted.reduce((sum, part, index) => sum + Math.abs((values[at + index] ?? 0) - part), 0);
        if (away < 60) count += 1;
      }
      return count;
    },
    [png, ink] as const,
  );
}
