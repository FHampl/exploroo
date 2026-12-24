/** Reads single pixels out of a picture the extension sent. */
import type { Page } from "@playwright/test";

export type Colour = [number, number, number];

export async function pixelsAt(page: Page, png: string, points: Record<string, [number, number]>) {
  return page.evaluate(
    async ([data, wanted]) => {
      const bytes = Uint8Array.from(atob(data), (one) => one.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes]));
      const canvas = document.createElement("canvas");
      Object.assign(canvas, { width: image.width, height: image.height });
      const context = canvas.getContext("2d");
      context?.drawImage(image, 0, 0);
      return Object.fromEntries(
        Object.entries(wanted).map(([name, [x, y]]) => [
          name,
          Array.from(context?.getImageData(x, y, 1, 1).data ?? []).slice(0, 3),
        ]),
      );
    },
    [png, points] as const,
  );
}
