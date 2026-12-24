/** What waits for the person's answer: one question, guarded changes, plug-ins. Each is shown until it is answered. */
import type { AskMessage, FromHub, PluginSettings } from "@exploroo/protocol";

export type OpenAsk =
  | { kind: "question"; message: AskMessage; remarkId: string; question: string }
  | { kind: "change"; message: AskMessage }
  | { kind: "plugin"; message: AskMessage; pluginId: string; fingerprint: string; settings: PluginSettings };

export class Asks {
  readonly #send: (message: FromHub) => void;
  readonly #changed: () => void;
  readonly #open = new Map<string, OpenAsk>();

  constructor(send: (message: FromHub) => void, changed: () => void) {
    this.#send = send;
    this.#changed = changed;
  }

  get count(): number {
    return this.#open.size;
  }

  /** The one question that is open. The AI asks one at a time (ISS-4.a). */
  get question(): Extract<OpenAsk, { kind: "question" }> | undefined {
    for (const ask of this.#open.values()) if (ask.kind === "question") return ask;
    return undefined;
  }

  get(id: string): OpenAsk | undefined {
    return this.#open.get(id);
  }

  open(ask: OpenAsk): void {
    this.#open.set(ask.message.id, ask);
    this.#send(ask.message);
    this.#changed();
  }

  /** Takes the card off the panel. */
  close(id: string): OpenAsk | undefined {
    const ask = this.#open.get(id);
    if (!ask) return undefined;
    this.#open.delete(id);
    this.#send({ ...ask.message, open: false });
    this.#changed();
    return ask;
  }

  closeAll(): OpenAsk[] {
    return [...this.#open.keys()].flatMap((id) => this.close(id) ?? []);
  }

  /** For a surface that has just connected. */
  replay(): void {
    for (const { message } of this.#open.values()) this.#send(message);
  }
}
