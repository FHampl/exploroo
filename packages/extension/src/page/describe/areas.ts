/** Finds everything a picture must have painted over: secret fields, secret texts and what cannot be read. */
import type { Box } from "@exploroo/protocol";
import type { FrameArea } from "../../wire/from-page.js";
import { boxFrom, boxOf, isEmpty } from "../dom/boxes.js";
import { elementsIn, isRendered } from "../dom/tree.js";
import { isSecretField } from "../redact/fields.js";
import { piecesOf } from "./text.js";

const EVERY_PIECE = 100_000;

function secretTexts(root: Element): Box[] {
  return Array.from(piecesOf(root, EVERY_PIECE))
    .filter((piece) => piece.isHidden)
    .flatMap(({ node }) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects(), boxFrom);
    });
}

/** The key in a message from the frame around this one. */
export function keyIn(data: unknown): string | undefined {
  if (typeof data !== "object" || data === null || !("explorooFrame" in data)) return undefined;
  const key = data.explorooFrame;
  return typeof key === "string" && key.length > 0 && key.length <= 100 ? key : undefined;
}

/** Not `randomUUID`, which is missing on every plain http site except localhost. */
const freshKey = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join("-");

/** The key goes into the frame, and only the layer inside knows what to do with it. */
function areaOf(frame: HTMLIFrameElement): FrameArea {
  const key = freshKey();
  frame.contentWindow?.postMessage({ explorooFrame: key }, "*");
  const box = boxOf(frame);
  const style = getComputedStyle(frame);
  const scale = frame.offsetWidth > 0 ? box.width / frame.offsetWidth : 1;
  const inset = (border: number, padding: string) => (border + Number.parseFloat(padding)) * scale;
  return {
    key,
    box,
    inner: {
      x: box.x + inset(frame.clientLeft, style.paddingLeft),
      y: box.y + inset(frame.clientTop, style.paddingTop),
      scale: scale || 1,
    },
  };
}

const UNREADABLE = "object,embed,fencedframe";

/** @param skip the layer's own host. */
export function areasOf(skip: Element): { secrets: Box[]; frames: FrameArea[] } {
  const secrets: Box[] = [];
  const frames: FrameArea[] = [];
  for (const element of elementsIn(document)) {
    if (element === skip || !isRendered(element)) continue;
    if (element.matches("iframe,frame")) frames.push(areaOf(element as HTMLIFrameElement));
    else if (element.matches(UNREADABLE) || isSecretField(element)) secrets.push(boxOf(element));
  }
  secrets.push(...secretTexts(document.body ?? document.documentElement));
  return { secrets: secrets.filter((box) => !isEmpty(box)), frames };
}
