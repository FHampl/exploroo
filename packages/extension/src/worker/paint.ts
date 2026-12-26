/** The only place that holds an unpainted picture of a page. Paints over what must not be seen, then cuts to size. */
import type { Box, View } from "@exploroo/protocol";
import { strokeFor } from "../page/draw/pen.js";
import { strokeBox, TAG, tagSpot } from "../page/draw/place.js";
import { cropAround, type Inner, type SeenMark, sizeFor } from "./look.js";

export interface Colours {
  ink: string;
  paper: string;
  redPen: string;
}

/** A painted picture of the whole window. */
export interface Shot {
  picture: Blob;
  view: View;
  marks: SeenMark[];
  /** How many areas were painted over. */
  masked: number;
}

interface Sized {
  data: string;
  width: number;
  height: number;
}

export interface Cut extends Sized {
  format: "image/png" | "image/jpeg";
  /** The copy for an AI, when the picture is longer than the AI may get. */
  forAi?: Sized;
  thumbnail?: string;
}

const PNG = "image/png";
const JPEG = "image/jpeg";
/** A PNG past this would not fit into one message to the hub, so a JPEG with the same dots goes. */
const MOST_PNG = 12_000_000;
const JPEG_QUALITY = 0.92;
const PACKED = "image/webp";
const THUMBNAIL = { longSide: 360, longest: 60_000, qualities: [0.75, 0.5, 0.3, 0.1] };
const PIECE = 0x8000;

function pen(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser gave no canvas.");
  context.imageSmoothingQuality = "high";
  return context;
}

function bytesOf(dataAddress: string): Uint8Array<ArrayBuffer> {
  const binary = atob(dataAddress.slice(dataAddress.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += PIECE)
    binary += String.fromCharCode(...bytes.subarray(at, at + PIECE));
  return btoa(binary);
}

const WINDOW: Inner = { x: 0, y: 0, scale: 1 };

/** Where the page has drawn it. A guess only for a page that has not said so. */
function placesOf({ box, drawn }: SeenMark, view: View): NonNullable<SeenMark["drawn"]> {
  if (drawn) return drawn;
  const stroke = strokeBox(box, "bug", view);
  return { stroke, tag: tagSpot(stroke, [], view), inner: WINDOW };
}

/** With the page's own strokes, so that the drawn part meets what the page has drawn beside it. */
function drawMark(
  context: OffscreenCanvasRenderingContext2D,
  mark: SeenMark,
  { view, colours }: { view: View; colours: Colours },
): void {
  const { number } = mark;
  const { stroke, tag, inner } = placesOf(mark, view);
  context.save();
  context.translate(inner.x, inner.y);
  context.scale(inner.scale, inner.scale);
  const path = new Path2D();
  path.addPath(new Path2D(strokeFor("bug", stroke, number)), new DOMMatrix([1, 0, 0, 1, stroke.x, stroke.y]));
  context.lineCap = "round";
  context.strokeStyle = colours.paper;
  context.lineWidth = 5.5;
  context.stroke(path);
  context.strokeStyle = colours.redPen;
  context.lineWidth = 2.2;
  context.stroke(path);
  const [tagX, tagY] = [tag.x + TAG / 2, tag.y + TAG / 2];
  context.fillStyle = colours.redPen;
  context.beginPath();
  context.arc(tagX, tagY, TAG / 2, 0, 2 * Math.PI);
  context.fill();
  context.fillStyle = colours.paper;
  context.font = "bold 13px serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(number), tagX, tagY + 1);
  context.restore();
}

/** Paints over, and draws again what the marks have lost under the paint. Nowhere else, or a mark would be there twice. */
function paintOver(context: OffscreenCanvasRenderingContext2D, raw: Raw, colours: Colours): void {
  if (raw.hidden.length === 0) return;
  const covered = new Path2D();
  for (const { x, y, width, height } of raw.hidden) covered.rect(x - 1, y - 1, width + 2, height + 2);
  context.fillStyle = colours.ink;
  context.fill(covered);
  context.clip(covered);
  for (const mark of raw.marks) drawMark(context, mark, { view: raw.view, colours });
}

export interface Raw {
  dataAddress: string;
  view: View;
  hidden: Box[];
  marks: SeenMark[];
}

export async function paint(raw: Raw, colours: Colours): Promise<Shot> {
  const { dataAddress, view, hidden, marks } = raw;
  const taken = await createImageBitmap(new Blob([bytesOf(dataAddress)]));
  const canvas = new OffscreenCanvas(taken.width, taken.height);
  const context = pen(canvas);
  context.drawImage(taken, 0, 0);
  const scale = taken.width / view.width;
  taken.close();
  context.scale(scale, scale);
  paintOver(context, raw, colours);
  return { picture: await canvas.convertToBlob({ type: PNG }), view, marks, masked: hidden.length };
}

async function thumbnailOf(picture: OffscreenCanvas): Promise<string | undefined> {
  const whole = { x: 0, y: 0, width: picture.width, height: picture.height };
  const { width, height } = sizeFor(whole, 1, THUMBNAIL.longSide);
  const small = new OffscreenCanvas(width, height);
  pen(small).drawImage(picture, 0, 0, width, height);
  for (const quality of THUMBNAIL.qualities) {
    const data = await base64Of(await small.convertToBlob({ type: "image/jpeg", quality }));
    const address = `data:image/jpeg;base64,${data}`;
    if (address.length <= THUMBNAIL.longest) return address;
  }
  return undefined;
}

/** Much smaller, and still sharp enough to read. What was painted over is painted over in here too. */
export async function pack({ picture }: Shot): Promise<string> {
  const whole = await createImageBitmap(picture);
  const canvas = new OffscreenCanvas(whole.width, whole.height);
  pen(canvas).drawImage(whole, 0, 0);
  whole.close();
  return base64Of(await canvas.convertToBlob({ type: PACKED, quality: 0.9 }));
}

export const unpack = (packed: string): Blob => new Blob([bytesOf(packed)], { type: PACKED });

async function encode(canvas: OffscreenCanvas, format: Cut["format"]) {
  const blob = await canvas.convertToBlob({ type: format, quality: JPEG_QUALITY });
  return { bytes: blob.size, data: await base64Of(blob) };
}

/** As a PNG, unless that is too large to send. */
async function asSent(canvas: OffscreenCanvas): Promise<{ format: Cut["format"]; data: string }> {
  const png = await encode(canvas, PNG);
  if (png.bytes <= MOST_PNG) return { format: PNG, data: png.data };
  return { format: JPEG, data: (await encode(canvas, JPEG)).data };
}

async function shrunk(whole: OffscreenCanvas, size: Omit<Sized, "data">, format: Cut["format"]) {
  const small = new OffscreenCanvas(size.width, size.height);
  pen(small).drawImage(whole, 0, 0, size.width, size.height);
  return { ...size, data: (await encode(small, format)).data };
}

/**
 * The part around the marks, without any the whole window, with every dot the screen had. An AI's copy is at most
 * `longSide` long.
 */
export async function cut(shot: Shot, boxes: readonly Box[], longSide: number): Promise<Cut> {
  const whole = await createImageBitmap(shot.picture);
  const crop = cropAround(boxes, shot.view);
  const scale = whole.width / shot.view.width;
  const { width, height } = sizeFor(crop, scale, Number.POSITIVE_INFINITY);
  const canvas = new OffscreenCanvas(width, height);
  const [x, y, w, h] = [crop.x, crop.y, crop.width, crop.height].map((side) => side * scale) as [
    number,
    number,
    number,
    number,
  ];
  pen(canvas).drawImage(whole, x, y, w, h, 0, 0, width, height);
  whole.close();
  const sent = await asSent(canvas);
  const small = sizeFor(crop, scale, longSide);
  const forAi = small.width < width ? await shrunk(canvas, small, sent.format) : undefined;
  const thumbnail = await thumbnailOf(canvas);
  return { ...sent, width, height, ...(forAi && { forAi }), ...(thumbnail ? { thumbnail } : {}) };
}
