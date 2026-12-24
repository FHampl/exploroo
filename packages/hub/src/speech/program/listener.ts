/** Takes the hub's messages and answers with words. One decode at a time, and a finished remark goes first. */
import { type FromEar, type ToEar, unpackSamples } from "../messages.js";
import type { Decode } from "./recognizer.js";
import { SpokenRemark } from "./remark.js";

const inMs = (seconds: number) => Math.round(seconds * 1000);

export class Listener {
  readonly #remarks = new Map<string, SpokenRemark>();
  readonly #say: (message: FromEar) => void;
  #decode: Decode | undefined;
  #isBusy = false;

  constructor(say: (message: FromEar) => void) {
    this.#say = say;
  }

  /** What was said while the model was loading has waited for this. */
  async start(decode: Decode): Promise<void> {
    this.#decode = decode;
    this.#say({ type: "ready" });
    await this.#work();
  }

  async take(message: ToEar): Promise<void> {
    if (message.type === "begin") this.#remarks.set(message.id, new SpokenRemark());
    if (message.type === "cancel") this.#remarks.delete(message.id);
    const remark = this.#remarks.get(message.id);
    if (message.type === "audio") remark?.add(unpackSamples(message.samples));
    if (message.type === "end") remark?.end();
    await this.#work();
  }

  #next(): [string, SpokenRemark] | undefined {
    const waiting = [...this.#remarks].filter(([, remark]) => remark.isDone || remark.wantsLook);
    return waiting.find(([, remark]) => remark.hasEnded) ?? waiting[0];
  }

  async #work(): Promise<void> {
    if (this.#isBusy || !this.#decode) return;
    this.#isBusy = true;
    for (let next = this.#next(); next; next = this.#next()) {
      const [id, remark] = next;
      if (!remark.isDone) await remark.look(this.#decode);
      // Thrown away while the model was busy with it.
      if (this.#remarks.get(id) !== remark) continue;
      const final = remark.isDone;
      if (final) this.#remarks.delete(id);
      if (!remark.isBetween) this.#tell(id, remark, final);
    }
    this.#isBusy = false;
  }

  #tell(id: string, remark: SpokenRemark, final: boolean): void {
    const words = remark.words.map(({ text, start, end }) => ({ text, start: inMs(start), end: inMs(end) }));
    this.#say({ type: "heard", id, text: words.map(({ text }) => text).join(" "), words, final });
  }
}
