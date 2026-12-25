/** What must survive the browser stopping the worker: the session, the open remark and its marks. Nothing the hub has. */
import type { Mark, Place, View } from "@exploroo/protocol";
import type { AnswerTo } from "../panel/link.js";

export interface SessionTab {
  id: number;
  /** Missing while the tab shows a page the session does not cover. */
  place?: Place | undefined;
  view?: View | undefined;
}

export interface KeptSession {
  /** The site it was started on. */
  origin: string;
  tabs: SessionTab[];
  /** The tab the person used last. */
  currentTab: number;
  /** The last covered page, for a remark made from elsewhere. */
  last: { place: Place; view: View };
  /** The hub has said once that it is on. From then on its "off" ends the session here too. */
  isConfirmed: boolean;
}

/** Where a mark is drawn, because only that frame can take it away or describe it. */
export interface Spot {
  number: number;
  tabId: number;
  frameId: number;
}

export interface KeptCapture {
  mode: "voice" | "text";
  /** The remark's id once it is spoken. Before that a name for its pictures. */
  key: string;
  startedAt: number;
  marks: Mark[];
  spots: Spot[];
  hearing: boolean;
  /** Only for a spoken one. `opening` until the microphone is really open. */
  phase?: "opening" | "open" | "ending";
  about?: AnswerTo | undefined;
  /** The microphone stays on: each pause ends the remark, and the next one begins. */
  handsFree?: boolean;
  /** The key the microphone was opened with. It stays while one remark follows another. */
  mic?: string;
  /** When the microphone was opened. `startedAt` is when this remark began. */
  since?: number;
}

/** Marks of a remark that was sent. They stay on the page until the next one begins. */
export interface Settled {
  remarkId: string;
  spots: Spot[];
}

export interface Kept {
  session: KeptSession | undefined;
  capture: KeptCapture | undefined;
  settled: Settled | undefined;
  pointing: boolean;
  /** Origins the session covers: allowed in the settings and by the browser. */
  sites: string[];
  /** As in the hub's last overview. */
  settingsSites: string[];
  readValues: string[];
  mask: string[];
}

const EMPTY: Kept = {
  session: undefined,
  capture: undefined,
  settled: undefined,
  pointing: false,
  sites: [],
  settingsSites: [],
  readValues: [],
  mask: [],
};

const KEY = "kept";

type Store = Pick<chrome.storage.StorageArea, "get" | "set">;

export class Memory {
  readonly #store: Store;
  readonly #changed: () => void;
  #kept: Kept = EMPTY;
  /** Set when nothing was kept: the browser or the extension has just started. */
  isNew = true;
  readonly ready: Promise<void>;

  constructor(store: Store, changed: () => void) {
    this.#store = store;
    this.#changed = changed;
    this.ready = this.#read();
  }

  get now(): Readonly<Kept> {
    return this.#kept;
  }

  change(changes: Partial<Kept>): void {
    this.#kept = { ...this.#kept, ...changes };
    void this.#store.set({ [KEY]: this.#kept });
    this.#changed();
  }

  /** Changes the open remark, unless it is another one by now. */
  changeCapture(key: string, changes: Partial<KeptCapture>): void {
    const { capture } = this.#kept;
    if (capture?.key === key) this.change({ capture: { ...capture, ...changes } });
  }

  changeSession(changes: Partial<KeptSession>): void {
    const { session } = this.#kept;
    if (session) this.change({ session: { ...session, ...changes } });
  }

  async #read(): Promise<void> {
    const found = (await this.#store.get(KEY))[KEY] as Partial<Kept> | undefined;
    this.isNew = found === undefined;
    this.#kept = { ...EMPTY, ...found };
    if (this.isNew) void this.#store.set({ [KEY]: this.#kept });
  }
}
