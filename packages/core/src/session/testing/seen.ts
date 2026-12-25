/** Everything a hub told a surface, and what a panel would show from it. */
import type { Draft, FromHub, ReplyMessage, StateMessage } from "@exploroo/protocol";

export class Seen {
  readonly sent: FromHub[] = [];

  of<T extends FromHub["type"]>(type: T): Extract<FromHub, { type: T }>[] {
    return this.sent.filter((message): message is Extract<FromHub, { type: T }> => message.type === type);
  }

  get state(): StateMessage {
    const last = this.of("state").at(-1);
    if (!last) throw new Error("No state was sent yet.");
    return last;
  }

  /** The drafts as a panel holds them: the newest of each, without the dismissed. */
  get desk(): Draft[] {
    const latest = new Map<string, Draft>();
    for (const { draft } of this.of("draft")) latest.set(draft.id, draft);
    return [...latest.values()].filter((draft) => draft.status !== "dismissed");
  }

  /** The conversation as a panel holds it: the newest text of each reply. */
  replies(from?: ReplyMessage["from"]): ReplyMessage[] {
    const latest = new Map<string, ReplyMessage>();
    for (const reply of this.of("reply")) reply.gone ? latest.delete(reply.id) : latest.set(reply.id, reply);
    return [...latest.values()].filter((reply) => from === undefined || reply.from === from);
  }

  /** The newest thing Exploroo said. */
  get said(): string {
    return this.replies("exploroo").at(-1)?.text ?? "";
  }

  /** The cards that wait for an answer. */
  get asks() {
    const open = new Map<string, Extract<FromHub, { type: "ask" }>>();
    for (const ask of this.of("ask")) ask.open ? open.set(ask.id, ask) : open.delete(ask.id);
    return [...open.values()];
  }
}
