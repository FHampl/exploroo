/** One engine with every outer edge faked, and the moves a test makes on it as a surface would. */
import {
  type Abilities,
  type Decision,
  type Draft,
  FromHub,
  type FromSurface,
  LARGEST_TO_BROWSER,
  type Mark,
  type NeedMessage,
} from "@exploroo/protocol";
import { plainFingerprint } from "../../delivery/testing/sample-draft.js";
import { PolicyGate } from "../../policy/gate.js";
import type { PictureFile } from "../../ports.js";
import { SettingsBook } from "../../settings/book.js";
import { createEngine, type Engine } from "../engine.js";
import type { EnginePorts } from "../ports.js";
import { FakeConnectors, FakeHealth, FakeLog, FakePlugins, FakeSpeaker, FakeSpeech } from "./edges.js";
import { FakeAi } from "./fake-ai.js";
import { FakeCouriers } from "./fake-couriers.js";
import { Disk, NO_PICTURES, SHOP } from "./fixtures.js";
import { Seen } from "./seen.js";
import { MemoryLeftPictures } from "./stores.js";
import { FakeTime, settle } from "./time.js";

export { ALL, Disk, NO_PICTURES, pictureFor, SETTINGS, SHOP } from "./fixtures.js";

/** Loud samples for 0.3 s, as a voice gives them. */
export const SOUND = "/3//f/9/".repeat(1600);
/** A mouse click: 20 ms of sound in a tenth of a second of quiet. */
export const CLICK = "AAAA".repeat(400) + "/3//f/9/".repeat(107) + "AAAA".repeat(456);

type Said = { id?: string; about?: { kind: "ask" | "draft"; id: string }; marks?: Mark[]; origin?: string };
type PlainDecision = Decision extends infer D ? (D extends Decision ? Omit<D, "type"> : never) : never;

export class Rig extends Seen {
  readonly time: FakeTime;
  readonly ai = new FakeAi();
  readonly speech = new FakeSpeech();
  readonly speaker = new FakeSpeaker();
  readonly couriers = new FakeCouriers();
  readonly connectors = new FakeConnectors();
  /** Files the person asked to see. */
  readonly opened: string[] = [];
  readonly leftPictures = new MemoryLeftPictures();
  /** Pictures that lie beside a file, by the file and where its text looks for them. */
  readonly placed = new Map<string, PictureFile>();
  readonly plugins = new FakePlugins();
  readonly health = new FakeHealth();
  readonly log = new FakeLog();
  readonly disk: Disk;
  readonly gate: PolicyGate;
  readonly book: SettingsBook;
  readonly engine: Engine;
  /** Messages that do not fit the protocol or the browser. Must stay empty. */
  readonly broken: string[] = [];
  /** Answers a `need` as a surface would. Without it nothing answers. */
  eye: ((need: NeedMessage) => FromSurface | undefined) | undefined;
  saveFails = false;
  #remarks = 0;
  #isDead = false;

  constructor(disk = new Disk(), changes: Partial<EnginePorts> = {}) {
    super();
    disk.boots += 1;
    this.time = new FakeTime(disk.boots);
    this.disk = disk;
    this.gate = new PolicyGate({ settings: () => this.book.current });
    this.book = new SettingsBook({ gate: this.gate, clock: this.time });
    this.book.load(disk.settings);
    this.engine = createEngine({ ...this.#ports(), ...changes });
  }

  /** The hub dies without a goodbye. Whatever it still had in the air reaches neither the disk nor the surface. */
  kill(): void {
    this.#isDead = true;
  }

  /** A port of a dead hub never answers. */
  #alive<A extends unknown[], R>(work: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
    return (...args) => (this.#isDead ? new Promise<R>(() => undefined) : work(...args));
  }

  #ports(): EnginePorts {
    const { disk, time } = this;
    const { drafts, remarks, evidence, delivered } = disk;
    return {
      send: (message) => this.#take(message),
      clock: time,
      timers: time,
      fingerprint: plainFingerprint,
      settings: this.book,
      saveSettings: this.#alive(async (file) => {
        if (this.saveFails) return { ok: false, problem: "The disk is full." };
        disk.settings = file;
        return { ok: true, value: undefined };
      }),
      settingsFile: "/home/you/.exploroo/settings.json",
      gate: this.gate,
      drafts: {
        put: this.#alive((entry) => drafts.put(entry)),
        all: this.#alive(() => drafts.all()),
        remove: this.#alive((id) => drafts.remove(id)),
      },
      remarks: {
        put: this.#alive((remark) => remarks.put(remark)),
        all: this.#alive(() => remarks.all()),
        remove: this.#alive((id) => remarks.remove(id)),
      },
      evidence: {
        keep: this.#alive((remarkId, picture) => evidence.keep(remarkId, picture)),
        read: this.#alive((id) => evidence.read(id)),
        drop: this.#alive((ids) => evidence.drop(ids)),
        dropAllExcept: this.#alive((ids) => evidence.dropAllExcept(ids)),
        usedBytes: this.#alive(() => evidence.usedBytes()),
      },
      leftPictures: this.leftPictures,
      openAi: this.ai.open,
      speech: this.speech,
      voicePacks: this.health,
      speaker: this.speaker,
      couriers: this.couriers,
      connectors: this.connectors,
      openFile: async (path) => {
        this.opened.push(path);
        return { ok: true, value: undefined };
      },
      placedPicture: async (file, path) => this.placed.get(`${file} ${path}`),
      plugins: this.plugins,
      probes: this.health,
      deliveredBefore: this.#alive(delivered.before),
      noteDelivered: this.#alive(delivered.note),
      log: this.log,
    };
  }

  #take(message: FromHub): void {
    if (this.#isDead) return;
    const parsed = FromHub.safeParse(message);
    if (!parsed.success) this.broken.push(`${message.type}: ${parsed.error.message}`);
    if (JSON.stringify(message).length > LARGEST_TO_BROWSER) this.broken.push(`${message.type}: too large`);
    this.sent.push(message);
    const answer = message.type === "need" ? this.eye?.(message) : undefined;
    if (answer) queueMicrotask(() => this.engine.receive(answer));
  }

  /** Sends one message and lets the engine do everything that needs no time. */
  async receive(message: FromSurface): Promise<void> {
    if (!this.#isDead) this.engine.receive(message);
    await settle();
  }

  async hello(abilities: Abilities = NO_PICTURES): Promise<void> {
    await this.engine.ready;
    await this.receive({ type: "hello", version: 1, surface: { kind: "test", name: "Test", abilities } });
  }

  place(origin = SHOP) {
    return { origin, address: `${origin}/orders/7`, title: "Order 7" };
  }

  async start(origin = SHOP): Promise<void> {
    const view = { width: 1200, height: 800, scale: 1 };
    await this.receive({ type: "session", action: "start", place: this.place(origin), view });
  }

  /** Hello and a session on the shop, as most tests begin. */
  async on(abilities: Abilities = NO_PICTURES): Promise<void> {
    await this.hello(abilities);
    await this.start();
  }

  async begin(mode: "voice" | "text", said: Said = {}): Promise<string> {
    this.#remarks += 1;
    const boot = this.disk.boots > 1 ? `${this.disk.boots}.` : "";
    const id = said.id ?? `remark-${boot}${this.#remarks}`;
    const view = { width: 1200, height: 800, scale: 1 };
    const about = said.about ? { about: said.about } : {};
    const place = this.place(said.origin);
    await this.receive({
      type: "remark",
      id,
      phase: "begin",
      mode,
      at: this.time.now(),
      place,
      view,
      ...about,
    });
    for (const mark of said.marks ?? []) await this.receive({ type: "remark", id, phase: "mark", mark });
    return id;
  }

  /** A whole typed remark. */
  async type(text: string, said: Said = {}): Promise<string> {
    const id = await this.begin("text", said);
    await this.receive({ type: "remark", id, phase: "end", at: this.time.now(), text });
    return id;
  }

  /** A whole spoken remark: the key goes down, sound arrives, the engine understands, the key goes up. */
  async speak(words: string, said: Said = {}): Promise<string> {
    const id = await this.begin("voice", said);
    await this.receive({ type: "remark", id, phase: "audio", sequence: 0, samples: "AAAAAAAA" });
    this.speech.understand(words);
    await this.receive({ type: "remark", id, phase: "end", at: this.time.now() });
    return id;
  }

  async decide(decision: PlainDecision): Promise<void> {
    await this.receive({ type: "decision", ...decision } as Decision);
  }

  /** Approves drafts as they are shown now. */
  async approve(...drafts: Draft[]): Promise<void> {
    const named = drafts.map(({ id, fingerprint }) => ({ id, fingerprint }));
    await this.decide({ action: "approve", drafts: named });
  }
}
