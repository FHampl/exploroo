/** Walks the frames of a tab from the top and measures each. A frame that cannot be proven to be ours is closed. */
import type { Box } from "@exploroo/protocol";
import { readMeasurement } from "../wire/check.js";
import { FRAME_ANSWER_MS, type FrameArea } from "../wire/from-page.js";
import { outOfFrame } from "../wire/rules.js";
import type { Inner, Look, SeenFrame } from "./look.js";
import { askFrame, type FrameAt, within } from "./pages.js";

interface Claim extends FrameAt {
  from: string;
}

const DEEPEST = 6;
const MOST_KEYS = 500;

/** The keys frames have handed in. A key is used once. */
export class FrameKeys {
  readonly #claims = new Map<string, Claim>();
  readonly #waiting = new Map<string, (claim: Claim) => void>();

  note(key: string, claim: Claim): void {
    const waiting = this.#waiting.get(key);
    if (waiting) {
      waiting(claim);
      return;
    }
    // The first one counts. A page that repeats a key it has seen changes nothing.
    if (!this.#claims.has(key)) this.#claims.set(key, claim);
    const [oldest] = this.#claims.keys();
    if (this.#claims.size > MOST_KEYS && oldest !== undefined) this.#claims.delete(oldest);
  }

  /** A frame we may not enter could pass its key on to one we may, so the key must come from the parent's origin. */
  async frameWith(key: string, tabId: number, parentOrigin: string): Promise<number | undefined> {
    const claim = this.#claims.get(key) ?? (await within(FRAME_ANSWER_MS, this.#claimOf(key)));
    this.#claims.delete(key);
    this.#waiting.delete(key);
    return claim?.tabId === tabId && claim.from === parentOrigin ? claim.frameId : undefined;
  }

  #claimOf(key: string): Promise<Claim> {
    return new Promise((resolve) => this.#waiting.set(key, resolve));
  }
}

type Seen = Pick<Look, "frames" | "closed">;

export class Frames {
  readonly keys = new FrameKeys();

  /** `undefined` when the page does not answer, so no picture of it may be shown. */
  async look(tabId: number): Promise<Look | undefined> {
    const inner = await zoomOf(tabId);
    const seen = inner && (await this.#walk({ tabId, frameId: 0 }, inner, 0));
    const [top] = seen?.frames ?? [];
    return seen && top ? { view: top.measured.view, ...seen } : undefined;
  }

  /** A box of one frame in the coordinates of the window. Unchanged when the frame cannot be found. */
  async toWindow({ tabId, frameId }: FrameAt, box: Box): Promise<Box> {
    if (frameId === 0) return box;
    const look = await this.look(tabId);
    const frame = look?.frames.find((one) => one.frameId === frameId);
    return frame ? outOfFrame(box, frame.inner) : box;
  }

  async #walk(at: FrameAt, inner: Inner, depth: number): Promise<Seen | undefined> {
    const measured = readMeasurement(await askFrame(at, { type: "measure" }));
    if (!measured) return undefined;
    const own: SeenFrame = { frameId: at.frameId, inner, measured };
    const parts = await Promise.all(
      measured.frames.map((area) => this.#enter(area, { tabId: at.tabId, own, depth })),
    );
    return {
      frames: [own, ...parts.flatMap(({ frames }) => frames)],
      closed: parts.flatMap(({ closed }) => closed),
    };
  }

  async #enter(area: FrameArea, from: { tabId: number; own: SeenFrame; depth: number }): Promise<Seen> {
    const { tabId, own, depth } = from;
    const closed = { frames: [], closed: [outOfFrame(area.box, own.inner)] };
    if (depth >= DEEPEST) return closed;
    const frameId = await this.keys.frameWith(area.key, tabId, own.measured.origin);
    if (frameId === undefined || frameId === own.frameId) return closed;
    const { x, y } = outOfFrame({ ...area.inner, width: 0, height: 0 }, own.inner);
    const inner = { x, y, scale: own.inner.scale * area.inner.scale };
    return (await this.#walk({ tabId, frameId }, inner, depth + 1)) ?? closed;
  }
}

/** Zoomed in with two fingers, the window shows a part of the page, and every box lies elsewhere in the picture. */
async function zoomOf(tabId: number): Promise<Inner | undefined> {
  const work = chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: () => {
      const { scale, offsetLeft, offsetTop } = visualViewport ?? { scale: 1, offsetLeft: 0, offsetTop: 0 };
      return { x: -offsetLeft * scale, y: -offsetTop * scale, scale };
    },
  });
  return (await within(1000, work))?.[0]?.result ?? undefined;
}
