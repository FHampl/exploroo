/** Walks the frames of a tab from the top and measures each. A frame that cannot be proven to be ours is closed. */
import type { Box } from "@exploroo/protocol";
import { readMeasurement } from "../wire/check.js";
import { FRAME_ANSWER_MS, type FrameArea } from "../wire/from-page.js";
import { outOfFrame } from "../wire/rules.js";
import type { Inner, Look, SeenFrame } from "./look.js";
import { askFrame, type FrameAt, framesOf, within } from "./pages.js";

interface Claim extends FrameAt {
  from: string;
}

const DEEPEST = 6;
const MOST_KEYS = 500;

/** The frames that could answer and have not yet. Without any left, a key nobody has claimed is a foreign frame's. */
class Missing {
  readonly #left: Set<number> | undefined;
  #tell = () => {};
  readonly none: Promise<undefined>;

  /** @param frames `undefined` when the browser did not say, and then every key gets its full time. */
  constructor(frames: number[] | undefined) {
    this.#left = frames && new Set(frames);
    this.none = new Promise((resolve) => {
      this.#tell = () => resolve(undefined);
    });
    if (this.#left?.size === 0) this.#tell();
  }

  found(frameId: number): void {
    this.#left?.delete(frameId);
    if (this.#left?.size === 0) this.#tell();
  }
}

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
  async frameWith(key: string, tabId: number, from: Asking): Promise<number | undefined> {
    const claim =
      this.#claims.get(key) ??
      (await within(FRAME_ANSWER_MS, Promise.race([this.#claimOf(key), from.missing.none])));
    this.#claims.delete(key);
    this.#waiting.delete(key);
    return claim?.tabId === tabId && claim.from === from.origin ? claim.frameId : undefined;
  }

  #claimOf(key: string): Promise<Claim> {
    return new Promise((resolve) => this.#waiting.set(key, resolve));
  }
}

type Seen = Pick<Look, "frames" | "closed">;
type Asking = { origin: string; missing: Missing };

interface Way {
  inner: Inner;
  depth: number;
  missing: Missing;
}

export class Frames {
  readonly keys = new FrameKeys();
  readonly #sites: () => readonly string[];

  constructor(sites: () => readonly string[]) {
    this.#sites = sites;
  }

  /** `undefined` when the page does not answer, so no picture of it may be shown. */
  async look(tabId: number): Promise<Look | undefined> {
    const [first, others] = await Promise.all([stateOfTop(tabId), framesOf(tabId)]);
    if (!first) return undefined;
    const sites = this.#sites();
    const ours = others.filter(({ frameId, origin }) => frameId !== 0 && sites.includes(origin));
    // Not even the top one is in the list when the browser gave no answer.
    const missing = new Missing(others.length > 0 ? ours.map(({ frameId }) => frameId) : undefined);
    const seen = await this.#walk({ tabId, frameId: 0 }, { inner: first.inner, depth: 0, missing });
    const [top] = seen?.frames ?? [];
    return seen && top ? { view: top.measured.view, scroll: first.scroll, ...seen } : undefined;
  }

  /** A box of one frame in the coordinates of the window. Unchanged when the frame cannot be found. */
  async toWindow({ tabId, frameId }: FrameAt, box: Box): Promise<Box> {
    if (frameId === 0) return box;
    const look = await this.look(tabId);
    const frame = look?.frames.find((one) => one.frameId === frameId);
    return frame ? outOfFrame(box, frame.inner) : box;
  }

  async #walk(at: FrameAt, { inner, depth, missing }: Way): Promise<Seen | undefined> {
    const measured = readMeasurement(await askFrame(at, { type: "measure" }));
    if (!measured) return undefined;
    const own: SeenFrame = { frameId: at.frameId, inner, measured };
    const parts = await Promise.all(
      measured.frames.map((area) => this.#enter(area, { tabId: at.tabId, own, depth, missing })),
    );
    return {
      frames: [own, ...parts.flatMap(({ frames }) => frames)],
      closed: parts.flatMap(({ closed }) => closed),
    };
  }

  async #enter(area: FrameArea, from: { tabId: number; own: SeenFrame } & Omit<Way, "inner">): Promise<Seen> {
    const { tabId, own, depth, missing } = from;
    const closed = { frames: [], closed: [outOfFrame(area.box, own.inner)] };
    if (depth >= DEEPEST) return closed;
    const frameId = await this.keys.frameWith(area.key, tabId, { origin: own.measured.origin, missing });
    if (frameId === undefined || frameId === own.frameId) return closed;
    const { x, y } = outOfFrame({ ...area.inner, width: 0, height: 0 }, own.inner);
    const inner = { x, y, scale: own.inner.scale * area.inner.scale };
    missing.found(frameId);
    return (await this.#walk({ tabId, frameId }, { inner, depth: depth + 1, missing })) ?? closed;
  }
}

/** Zoomed in with two fingers, the window shows a part of the page, and every box lies elsewhere in the picture. */
async function stateOfTop(tabId: number): Promise<{ inner: Inner; scroll: Look["scroll"] } | undefined> {
  const work = chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    injectImmediately: true,
    func: () => {
      const { scale, offsetLeft, offsetTop } = visualViewport ?? { scale: 1, offsetLeft: 0, offsetTop: 0 };
      const inner = { x: -offsetLeft * scale, y: -offsetTop * scale, scale };
      return { inner, scroll: { x: scrollX, y: scrollY } };
    },
  });
  return (await within(1000, work))?.[0]?.result ?? undefined;
}
