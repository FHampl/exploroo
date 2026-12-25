/** What was said in this session. A surface that connects later is told all of it again. */
import type { FromHub, ReplyMessage } from "@exploroo/protocol";

export interface Line {
  id: string;
  /** The remark it belongs to. The panel shows them together. */
  remarkId?: string;
  text: string;
  /** False while words still arrive. */
  final?: boolean;
  aloud?: boolean;
  /** Offers to try the remark again. */
  problem?: boolean;
  undo?: { changeId: string; what: string };
}

const LONGEST = 8000;
const MOST_KEPT = 300;

export class Conversation {
  readonly #send: (message: FromHub) => void;
  readonly #said = new Map<string, ReplyMessage>();

  constructor(send: (message: FromHub) => void) {
    this.#send = send;
  }

  you(line: Line): void {
    this.#say("you", line);
  }

  exploroo(line: Line): void {
    this.#say("exploroo", line);
  }

  has(id: string): boolean {
    return this.#said.has(id);
  }

  /** The reply that offers to try this remark again. */
  problemOf(remarkId: string): string | undefined {
    const replies = [...this.#said.values()];
    return replies.findLast((reply) => reply.problem && reply.remarkId === remarkId)?.id;
  }

  /** Takes a reply off the panel and out of the memory, because its remark was thrown away. */
  gone(id: string): void {
    const reply = this.#said.get(id);
    if (!reply) return;
    this.#said.delete(id);
    const { from, remarkId } = reply;
    const about = remarkId === undefined ? {} : { remarkId };
    const empty = { text: "", final: true, aloud: false, problem: false, gone: true };
    this.#send({ type: "reply", from, id, ...about, ...empty });
  }

  /** The same for everything said about one remark. A change that can still be undone stays. */
  goneAbout(remarkId: string): void {
    const about = [...this.#said.values()].filter((reply) => reply.remarkId === remarkId && !reply.undo);
    for (const { id } of about) this.gone(id);
  }

  /** For a surface that has just connected. */
  replay(): void {
    for (const reply of this.#said.values()) this.#send(reply);
  }

  /** Empties the memory, except for what still needs the person. */
  forget(keep: (reply: ReplyMessage) => boolean): void {
    for (const [id, reply] of this.#said) if (!keep(reply)) this.#said.delete(id);
  }

  #say(from: ReplyMessage["from"], line: Line): void {
    const message: ReplyMessage = {
      type: "reply",
      from,
      id: line.id,
      text: line.text.length > LONGEST ? `${line.text.slice(0, LONGEST - 1)}…` : line.text,
      final: line.final ?? true,
      aloud: line.aloud ?? false,
      problem: line.problem ?? false,
      ...(line.remarkId === undefined ? {} : { remarkId: line.remarkId }),
      ...(line.undo ? { undo: line.undo } : {}),
    };
    this.#said.delete(message.id);
    this.#said.set(message.id, message);
    if (this.#said.size > MOST_KEPT) {
      const [oldest] = this.#said.keys();
      if (oldest !== undefined) this.#said.delete(oldest);
    }
    this.#send(message);
  }
}
