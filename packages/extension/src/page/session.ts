/** One running session in one frame: puts the parts together, and takes every one of them away again at the end. */
import type { FromPage } from "../wire/from-page.js";
import type { PageAnswers, RunningState, ToPage } from "../wire/to-page.js";
import { areasOf, keyIn } from "./describe/areas.js";
import { outlineOf } from "./describe/outline.js";
import { describe } from "./describe/target.js";
import { rounded, viewNow } from "./dom/boxes.js";
import { Curtain } from "./draw/curtain.js";
import { Host } from "./draw/host.js";
import { Motion } from "./draw/motion.js";
import { Sign } from "./draw/sign.js";
import { type Gate, PRESSES } from "./gate.js";
import type { Link } from "./link.js";
import { Journal } from "./path/journal.js";
import { Steps } from "./path/steps.js";
import { TroubleEar } from "./path/trouble.js";
import { originNow, Whereabouts } from "./path/where.js";
import { Keys } from "./point/keys.js";
import { Pointing } from "./point/pointing.js";
import { Rests } from "./point/rests.js";
import { allowValues, watchPasswords } from "./redact/fields.js";
import { hideAlso } from "./redact/scrub.js";

type Question = Exclude<ToPage, { type: "state" | "flush" | "sign" }>;
type Reply = PageAnswers[keyof PageAnswers] | undefined;

export class Session {
  readonly #link: Link;
  readonly #gate: Gate;
  #state: RunningState;
  readonly #host = new Host();
  readonly #curtain = new Curtain(this.#host.stage);
  readonly #sign: Sign | undefined;
  readonly #pointing: Pointing;
  readonly #keys: Keys;
  readonly #rests: Rests;
  readonly #journal: Journal;
  readonly #steps: Steps;
  readonly #trouble: TroubleEar;
  readonly #where: Whereabouts;
  readonly #motion: Motion;
  readonly #stopWatchingPasswords: () => void;

  constructor(link: Link, gate: Gate, state: RunningState, isLate: boolean) {
    this.#link = link;
    this.#gate = gate;
    this.#state = state;
    this.#journal = new Journal((steps, trouble) => link.tell({ type: "journey", steps, trouble }));
    this.#steps = new Steps((step) => this.#journal.step(step));
    this.#trouble = new TroubleEar((trouble) => this.#journal.trouble(trouble));
    this.#where = new Whereabouts(
      () => this.#journal.step({ kind: "navigate" }),
      (place, view) => link.tell({ type: "moved", place, view }),
    );
    this.#rests = new Rests((element, at) => link.tell({ type: "rest", at, target: describe(element) }));
    this.#pointing = new Pointing(this.#host, {
      entered: () => link.tell({ type: "pointer" }),
      seen: (element) => this.#rests.see(element),
      marked: (mark) => link.mark({ type: "mark", ...mark }),
      changed: () => this.#motion.watch(this.#pointing.isDrawing),
    });
    this.#keys = new Keys({
      tell: (key) => this.#tellKey(key),
      go: (way) => this.#pointing.go(way),
      mark: () => this.#pointing.markCurrent(),
    });
    this.#motion = new Motion({
      follow: () => this.#follow(),
      settled: () => this.#pointing.dimCovered(),
      look: () => this.#look(),
    });
    this.#sign = window === top ? new Sign(this.#host.stage, isLate) : undefined;
    this.#stopWatchingPasswords = watchPasswords();
    this.#start();
  }

  #start(): void {
    this.#host.start();
    this.#gate.open((event) => this.#hear(event));
    this.#motion.start();
    this.#where.start();
    this.update(this.#state);
    this.#trouble.start();
    if (window === top) this.#journal.step({ kind: "open" });
  }

  stop(): void {
    this.#gate.close();
    this.#keys.letGo();
    this.#journal.close();
    this.#trouble.stop();
    this.#where.stop();
    this.#rests.talk(false);
    this.#motion.stop();
    this.#curtain.open();
    this.#stopWatchingPasswords();
    this.#host.stop();
  }

  update(state: RunningState): void {
    if (isRemarkSent(this.#state, state)) this.#pointing.retreat();
    this.#state = state;
    hideAlso(state.mask);
    allowValues(state.readValues.includes(originNow()));
    this.#pointing.look(state.pointing || state.talking);
    this.#rests.talk(state.talking);
    this.#sign?.show(state.sign);
  }

  /** Afterwards the worker has everything that happened up to now. */
  async flush(): Promise<true> {
    await this.#journal.flush();
    return true;
  }

  async showSign(isShown: boolean): Promise<true> {
    if (isShown) this.#curtain.open();
    else await this.#curtain.close();
    return true;
  }

  answer(question: Question): Reply {
    if (question.type === "measure") return this.#measure();
    if (question.type === "outline") return outlineOf(document.documentElement, this.#host.element);
    if (question.type === "element") return this.#pointing.details(question.number);
    if (question.type === "leave") this.#pointing.leave();
    else if (question.type === "remove-mark") this.#pointing.remove(question.number);
    else if (question.type === "clear-marks") this.#pointing.clear();
    else this.#pointing.setKind(question.number, question.kind);
    return undefined;
  }

  #measure(): PageAnswers["measure"] {
    // Whoever measures takes a picture next, so nothing may be half drawn in it.
    this.#pointing.marks.finish();
    this.#pointing.follow();
    const { secrets, frames } = areasOf(this.#host.element);
    return {
      origin: originNow(),
      view: viewNow(),
      secrets: secrets.map(rounded),
      marks: this.#pointing.marks.measured(),
      frames,
    };
  }

  #tellKey(key: Extract<FromPage, { type: "key" }>["key"]): void {
    // Everything that happened before a remark must be known before it begins.
    this.#journal.flush();
    this.#link.tell({ type: "key", at: Date.now(), key });
  }

  #follow(): boolean {
    this.#host.keep();
    return this.#pointing.follow();
  }

  #look(): void {
    if (!this.#link.check()) return;
    this.#gate.arm();
    this.#host.keep();
    this.#host.calibrate();
    this.#where.look();
    const { x, y } = this.#pointing.pointer.at ?? { x: innerWidth / 2, y: innerHeight / 2 };
    if (this.#host.isCovered(x, y)) this.#host.raise();
    if (!this.#pointing.isDrawing) return;
    if (this.#pointing.follow()) this.#motion.nudge();
    else this.#pointing.dimCovered();
  }

  #hear(event: Event): void {
    if (event instanceof KeyboardEvent) this.#key(event);
    else if (PRESSES.has(event.type) || event.type === "pointermove") this.#press(event);
    else this.#other(event);
  }

  #key(event: KeyboardEvent): void {
    const isOurs = event.type === "keydown" ? this.#keys.down(event, this.#state) : this.#keys.up(event);
    if (isOurs) swallow(event);
    else this.#steps.see(event);
  }

  #press(event: Event): void {
    const { pointer } = this.#pointing;
    if (event.type === "pointermove") pointer.moved(event as PointerEvent);
    else if (!this.#state.pointing) this.#steps.see(event);
    else {
      if (event.type === "pointerdown") pointer.pressed(event as PointerEvent);
      if (event.type === "pointerup") pointer.released(event as PointerEvent);
      swallow(event);
    }
  }

  #other(event: Event): void {
    if (event.type === "message") this.#frameKey(event as MessageEvent);
    else if (event.type === "toggle") this.#opened(event as ToggleEvent);
    else if (event.type === "fullscreenchange") this.#host.raise();
    else if (event.type === "pagehide") this.#journal.flush();
    else if (event.type === "blur") {
      if (event.target === window) this.#keys.letGo();
    } else this.#steps.see(event);
  }

  /** Something of the page has opened above us, or the page has closed us. */
  #opened(event: ToggleEvent): void {
    if (event.target === this.#host.element) this.#host.keep();
    else if (event.newState === "open") this.#host.raise();
  }

  #frameKey(event: MessageEvent): void {
    const key = keyIn(event.data);
    if (!key) return;
    event.stopImmediatePropagation();
    if (event.source === parent && window !== top)
      this.#link.tell({ type: "frame", key, from: event.origin });
  }
}

/** The microphone closes, or the AI begins to think. */
const isRemarkSent = (before: RunningState, now: RunningState) =>
  (before.talking && !now.talking) || (before.sign.state !== "thinking" && now.sign.state === "thinking");

function swallow(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}
