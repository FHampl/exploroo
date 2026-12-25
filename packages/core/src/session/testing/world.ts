/** A person, an AI and a tracker that do random things from one seed, and a record of what they did. */
import type { Draft, FromHub } from "@exploroo/protocol";
import { SCRIPTS, type Script, type Turn } from "./fake-ai.js";
import { ALL, Disk, pictureFor, Rig } from "./rig.js";

/** Small and fast, and the same numbers for the same seed on every machine. */
function numbers(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export const needsPerson = ({ status }: Draft) =>
  status === "waiting" || status === "failed" || status === "unknown";

export class World {
  readonly disk = new Disk();
  /** Every hub that ran on the disk. The last one is alive. */
  readonly rigs: Rig[] = [];
  /** The title of each draft the person approved exactly as it was shown, once per click. */
  readonly approved: string[] = [];
  /** Remarks the AI answered in words, or with a proposal, instead of a draft. */
  readonly answered = new Set<string>();
  /** Remarks the person threw away. */
  readonly forgotten = new Set<string>();
  /** What was done, for the one who reads a failure. */
  readonly trail: string[] = [];
  /** When set, the AI drafts every remark and the tracker takes every issue. */
  isCalm = false;
  readonly #next: () => number;
  #count = 0;

  constructor(seed: number) {
    this.#next = numbers(seed);
    this.boot();
  }

  get rig(): Rig {
    const rig = this.rigs.at(-1);
    if (!rig) throw new Error("No hub was started.");
    return rig;
  }

  /** Starts a hub on the disk, as after a crash or for the first time. */
  boot(): Rig {
    const rig = new Rig(this.disk);
    rig.ai.script = (turn) => this.#ai(turn);
    rig.eye = (need) => (this.isCalm || this.chance(0.7) ? pictureFor(need) : undefined);
    this.rigs.push(rig);
    return rig;
  }

  roll(): number {
    return this.#next();
  }

  chance(share: number): boolean {
    return this.#next() < share;
  }

  pick<T>(items: readonly T[]): T | undefined {
    return items[Math.floor(this.#next() * items.length)];
  }

  /** A title no other draft has, and that is no part of another title. */
  title(kind: string): string {
    this.#count += 1;
    return `${kind}-${this.#count}-end`;
  }

  /** Everything any hub on this disk told a surface. */
  get sent(): FromHub[] {
    return this.rigs.flatMap((rig) => rig.sent);
  }

  /** The text of everything that left for a tracker or a file, one entry per attempt. */
  get deliveries(): string[] {
    return this.rigs.flatMap(({ couriers }) => [
      ...couriers.calls.map(({ fields }) => String(fields.title)),
      ...couriers.files.map(({ text }) => text),
    ]);
  }

  async hello(): Promise<void> {
    await this.rig.hello(ALL);
  }

  #ai(turn: Turn): ReturnType<Script> {
    const roll = this.isCalm ? 0 : this.#next();
    const script = this.#behaviour(roll);
    return script(turn);
  }

  /** What the AI does with a prompt: each line is the share of all prompts up to which it applies. */
  #behaviour(roll: number): Script {
    const either = <T>(one: T, other: T) => (this.chance(0.5) ? one : other);
    const ways: readonly [upTo: number, make: () => Script][] = [
      [0.46, () => SCRIPTS.drafts({ title: this.title("Case") })],
      [0.56, () => SCRIPTS.asks(`Which one, number ${this.title("q")}?`)],
      [0.64, () => this.#answers(SCRIPTS.says("That is how ", "it is meant to work."))],
      [0.7, () => SCRIPTS.silent()],
      [0.76, () => SCRIPTS.hangs("Hm")],
      [0.82, () => SCRIPTS.fails("The model is overloaded.")],
      [0.86, () => SCRIPTS.crashes()],
      [0.91, () => this.#answers(this.#proposes(["reply", "length"], either("short", "medium")))],
      [0.95, () => this.#answers(this.#proposes(["destination"], either("notes", "tracker")))],
    ];
    const way = ways.find(([upTo]) => roll < upTo)?.[1] ?? (() => this.#twice());
    return way();
  }

  /** Notes that the AI dealt with a remark without a draft, once the hub has read its turn to the end. */
  #answers(script: Script): Script {
    const { answered } = this;
    return async function* answer(turn) {
      yield* script(turn);
      if (!turn.signal.aborted) answered.add(turn.prompt.remarkId);
    };
  }

  #proposes(path: string[], value: string): Script {
    return async function* propose({ tools }) {
      const answer = await tools.call("propose_settings_change", {
        why: "Asked.",
        changes: [{ path, value }],
      });
      yield { type: "text", text: answer.ok ? "Done." : "That cannot be changed." };
    };
  }

  /** Two drafts from one remark. */
  #twice(): Script {
    const first = SCRIPTS.drafts({ title: this.title("Case") }, "");
    const second = SCRIPTS.drafts({ title: this.title("Case") });
    return async function* twice(turn) {
      yield* first(turn);
      yield* second(turn);
    };
  }
}
