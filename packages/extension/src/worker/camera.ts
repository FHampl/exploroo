/** Takes a picture of the visible page, only of a covered page in front, and only when nothing moved meanwhile. */
import { hiddenIn, isSameLook, type Look, marksIn } from "./look.js";
import { pause, within } from "./pages.js";
import { type Colours, paint, type Shot } from "./paint.js";

export const REASONS = {
  off: "No session is on, so nothing may be captured.",
  notHere: "The page in front is not part of this session.",
  notInFront: "The tab of this session is not in front.",
  noGrant:
    "The browser gives no picture of this site yet. Press the Exploroo icon in the toolbar, or its shortcut, once on this page. After that pictures work here.",
  noAnswer: "The browser gave no picture in time. The window may be covered or minimised.",
  noLayer: "The page did not say what must be hidden, so no picture was taken. Reload the page.",
  moving: "The page kept moving, so what must be hidden could not be painted over safely.",
  failed: "The browser could not take a picture of this page.",
} as const;

export type Taken = { ok: true; shot: Shot } | { ok: false; reason: string };

export interface CameraWork {
  /** Why no picture may be taken of this tab now, or the window it is in. */
  mayShoot(tabId: number): Promise<{ windowId: number } | { reason: string }>;
  look(tabId: number): Promise<Look | undefined>;
  capture(windowId: number): Promise<string>;
  colours: Colours;
}

/** A covered window never answers at all. */
const PICTURE_MS = 4000;
/** The browser allows two pictures a second. */
const BETWEEN_MS = 520;
const TRIES = 2;

const refuse = (reason: string): Taken => ({ ok: false, reason });
const hidesNothing = (look: Look) => hiddenIn(look).length === 0;

export class Camera {
  readonly #work: CameraWork;
  #last: Promise<unknown> = Promise.resolve();
  #tookAt = 0;

  constructor(work: CameraWork) {
    this.#work = work;
  }

  shoot(tabId: number): Promise<Taken> {
    const next = this.#last.then(() => this.#shoot(tabId)).catch(() => refuse(REASONS.failed));
    this.#last = next;
    return next;
  }

  async #shoot(tabId: number): Promise<Taken> {
    for (let left = TRIES; left > 0; left--) {
      const taken = await this.#try(tabId, left === 1);
      if (taken) return taken;
    }
    return refuse(REASONS.moving);
  }

  /** `undefined` when the page moved. The picture is thrown away then. */
  async #try(tabId: number, isLast: boolean): Promise<Taken | undefined> {
    await pause(Math.max(0, this.#tookAt + BETWEEN_MS - Date.now()));
    const may = await this.#work.mayShoot(tabId);
    if ("reason" in may) return refuse(may.reason);
    const before = await this.#work.look(tabId);
    if (!before) return refuse(REASONS.noLayer);
    this.#tookAt = Date.now();
    const answer = await this.#capture(may.windowId);
    if ("reason" in answer) return refuse(answer.reason);
    const [after, still] = await Promise.all([this.#work.look(tabId), this.#work.mayShoot(tabId)]);
    // Another tab may have come to the front, and then the picture shows that one.
    if ("reason" in still) return refuse(still.reason);
    if (!after || still.windowId !== may.windowId) return undefined;
    const isSafe = isSameLook(before, after) || (isLast && hidesNothing(before) && hidesNothing(after));
    if (!isSafe) return undefined;
    const raw = {
      dataAddress: answer.dataAddress,
      view: before.view,
      hidden: hiddenIn(before),
      marks: marksIn(before),
    };
    return { ok: true, shot: await paint(raw, this.#work.colours) };
  }

  async #capture(windowId: number): Promise<{ dataAddress: string } | { reason: string }> {
    let problem = "";
    const work = this.#work.capture(windowId).catch((error: unknown) => {
      problem = String(error);
      return undefined;
    });
    const dataAddress = await within(PICTURE_MS, work);
    if (dataAddress) return { dataAddress };
    if (/activeTab|all_urls/i.test(problem)) return { reason: REASONS.noGrant };
    return { reason: problem ? REASONS.failed : REASONS.noAnswer };
  }
}
