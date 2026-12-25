/** A finished remark on its way to a draft: noted on disk, given a picture, queued, and tried again when asked. */
import type { Abilities, RemarkMessage } from "@exploroo/protocol";
import type { Remark } from "../context/remark-recorder.js";
import type { DeliveryDesk } from "../delivery/desk.js";
import type { Asks } from "./asks.js";
import { joinTrouble } from "./draft-parts.js";
import { isOpen } from "./drafts.js";
import { inTurn } from "./guard.js";
import type { Journey } from "./journey.js";
import { KeptRemark } from "./kept-remark.js";
import type { Needs } from "./needs.js";
import type { Pictures } from "./pictures.js";
import type { PluginCalls } from "./plugin-calls.js";
import type { PromptQueue } from "./prompt-queue.js";
import type { Shared } from "./shared.js";
import { joinSaid, type Thread, type Threads, toKept } from "./threads.js";
import { SAYS, TELLS } from "./words.js";

type Begin = Extract<RemarkMessage, { phase: "begin" }>;

/** How long the AI waits for the picture of the moment. The draft gets it whenever it comes. */
const PICTURE_SOON_MS = 700;
/** CTX-3.c: at most this many pixels on the long side when a picture goes to an AI. */
const PICTURE_LONG_SIDE = 1000;
const NOTE_WITHIN_MS = 5000;
const MOST_SAID = 20;

export interface RemarkParts {
  threads: Threads;
  journey: Journey;
  asks: Asks;
  queue: PromptQueue;
  needs: Needs;
  pictures: Pictures;
  desk: DeliveryDesk;
  /** The plug-ins that add to a remark. */
  calls: Pick<PluginCalls, "note">;
  abilities(): Abilities;
}

export class Remarks {
  readonly #shared: Shared;
  readonly #parts: RemarkParts;
  /** One journal write after the other, so a late note never brings back a remark that is drafted. */
  readonly #inTurn = inTurn();
  readonly #unnoted = new Set<string>();

  constructor(shared: Shared, parts: RemarkParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  /** Why a remark may not begin here and now, in words for the person (SEC-1). */
  refusal({ place }: Begin): string | undefined {
    const { journey } = this.#parts;
    if (!journey.on) return SAYS.session.off;
    return journey.covers(place.origin) ? undefined : SAYS.session.elsewhere(place.origin);
  }

  /** Words that answer the open question belong to the remark it was asked about (ISS-4.a). */
  rootOf({ id, about }: Begin): string {
    if (about?.kind !== "ask") return id;
    const ask = this.#parts.asks.get(about.id);
    return ask?.kind === "question" && this.#parts.threads.isOpen(ask.remarkId) ? ask.remarkId : id;
  }

  /** Gives the id of the remark these words became part of. `lost` says what the speech engine did not write down. */
  finished(remark: Remark, root: string, endedAt: number, lost?: "all" | "end"): string {
    const answered = root === remark.id ? undefined : this.#answered(root);
    const thread = answered ? this.#join(answered, remark, endedAt) : this.#open(remark, endedAt);
    this.note(thread);
    this.#look(thread, remark.id);
    this.#parts.calls.note(thread);
    const tell = lost === "all" ? TELLS.wordsLost : TELLS.wordsCut;
    this.#parts.queue.add({ remarkId: thread.id, ...(lost ? { note: tell(thread.id) } : {}) });
    return thread.id;
  }

  /** Writes the remark where a crash cannot take it (SPD-3.c). */
  note(thread: Thread): void {
    if (thread.stage === "done") return;
    const { guard, ports, talk } = this.#shared;
    const put = () => ports.remarks.put(toKept(thread)).then(() => true);
    void this.#inTurn(() => guard.within("remarks.put", NOTE_WITHIN_MS, put, false)).then((isNoted) => {
      if (isNoted || this.#unnoted.has(thread.id)) return;
      this.#unnoted.add(thread.id);
      talk.exploroo({ id: ports.clock.id("reply"), remarkId: thread.id, text: SAYS.remark.notNoted });
    });
  }

  /** The remark is drafted or answered: it leaves the journal, and its pictures go when no draft holds them. */
  settled(thread: Thread): void {
    const { guard, ports } = this.#shared;
    thread.fresh = undefined;
    const remove = () => ports.remarks.remove(thread.id);
    void this.#inTurn(() => guard.within("remarks.remove", NOTE_WITHIN_MS, remove, undefined));
    this.#parts.pictures.release([thread.id]);
  }

  /** The person skipped the question. The AI drafts with what it knows. */
  skip(askId: string): void {
    const { asks, queue, threads } = this.#parts;
    const ask = asks.get(askId);
    if (ask?.kind !== "question") return;
    asks.close(askId);
    const thread = threads.get(ask.remarkId);
    if (thread?.stage !== "queued" && thread?.stage !== "asking") return;
    thread.stage = "queued";
    queue.add({ remarkId: thread.id, note: TELLS.skipped(thread.id) });
  }

  /** CHO-1.d: a kept remark goes to the AI again, with everything it had. */
  retry(remarkId: string): void {
    const { talk } = this.#shared;
    const thread = this.#parts.threads.get(remarkId);
    if (thread?.stage === "kept") {
      thread.stage = "queued";
      if (!thread.notes) this.#parts.calls.note(thread);
      talk.exploroo({ id: thread.replyId, remarkId, text: SAYS.again, final: false });
      this.#parts.queue.add({ remarkId });
      return;
    }
    const offer = thread ? undefined : talk.problemOf(remarkId);
    if (offer !== undefined) talk.exploroo({ id: offer, remarkId, text: SAYS.remark.gone });
  }

  /** The person throws a kept remark away: its note on disk, its pictures and all that was said about it go. */
  forget(remarkId: string): void {
    const { talk } = this.#shared;
    const thread = this.#parts.threads.get(remarkId);
    // A remark that is being drafted, or was, is not thrown away from under the AI or its draft.
    if (thread ? thread.stage !== "kept" : talk.problemOf(remarkId) === undefined) return;
    if (thread) {
      thread.stage = "done";
      this.settled(thread);
    }
    talk.goneAbout(remarkId);
    this.#shared.touch();
  }

  /** A new session drafts what an earlier one left unfinished. */
  retryKept(): void {
    for (const thread of this.#parts.threads.open) if (thread.stage === "kept") this.retry(thread.id);
  }

  /** The session stops. What is not drafted stays for a retry, here and on disk. `drafted` was handed in already. */
  keepOpen(drafted: string | undefined): void {
    for (const thread of this.#parts.threads.open) {
      const wasKept = thread.stage === "kept";
      thread.stage = thread.id === drafted ? "done" : "kept";
      if (thread.stage === "done") this.settled(thread);
      else if (!wasKept) this.#offer(thread, SAYS.session.stopped);
    }
  }

  /** After a start: what an earlier run left unfinished comes back with an offer to try again. */
  restore(kept: readonly unknown[]): void {
    const { desk, threads } = this.#parts;
    for (const raw of kept) {
      const parsed = KeptRemark.safeParse(raw);
      if (!parsed.success) {
        this.#shared.log.note("remark.unreadable");
        continue;
      }
      const thread: Thread = { ...parsed.data, stage: "kept", replyId: "", soon: Promise.resolve() };
      if (threads.get(thread.id)) continue;
      // The run before ended between the draft and the note that the remark was done.
      if (desk.drafts.some((draft) => draft.remarkIds.includes(thread.id))) this.settled(thread);
      else this.#bringBack(thread);
    }
  }

  #bringBack(thread: Thread): void {
    const { ports, talk } = this.#shared;
    thread.replyId = ports.clock.id("reply");
    this.#parts.threads.add(thread);
    for (const { surfaceId, remark } of thread.said) {
      talk.you({ id: `said-${surfaceId}`, remarkId: thread.id, text: remark.words.text });
    }
    this.#offer(thread, SAYS.session.closed);
  }

  #offer(thread: Thread, text: string): void {
    thread.fresh = undefined;
    this.#shared.talk.exploroo({ id: thread.replyId, remarkId: thread.id, text, problem: true });
  }

  #answered(root: string): Thread | undefined {
    const thread = this.#parts.threads.get(root);
    const isAsked = this.#parts.asks.question?.remarkId === root;
    const isWaiting = thread?.stage === "queued" || thread?.stage === "asking";
    return thread && isAsked && isWaiting && thread.said.length < MOST_SAID ? thread : undefined;
  }

  #join(thread: Thread, remark: Remark, endedAt: number): Thread {
    const { asks, journey } = this.#parts;
    const ask = asks.question;
    joinSaid(thread, remark);
    if (ask) {
      thread.question = ask.question;
      asks.close(ask.message.id);
    }
    const seen = journey.seenUntil(endedAt);
    if (seen.path.length > 0) thread.path = seen.path;
    thread.trouble = joinTrouble(thread.trouble, seen.trouble);
    thread.troubleTotal += seen.troubleTotal;
    thread.stage = "queued";
    thread.endedAt = endedAt;
    return thread;
  }

  #open(remark: Remark, endedAt: number): Thread {
    const { desk, journey, threads } = this.#parts;
    const corrected = remark.about?.kind === "draft" ? desk.get(remark.about.id) : undefined;
    const thread: Thread = {
      id: remark.id,
      said: [{ surfaceId: remark.id, offset: 0, remark }],
      ...journey.seenUntil(endedAt),
      pictures: [],
      stage: "queued",
      endedAt,
      replyId: this.#shared.ports.clock.id("reply"),
      soon: Promise.resolve(),
      ...(corrected && isOpen(corrected) ? { corrects: corrected.id } : {}),
    };
    threads.add(thread);
    return thread;
  }

  /** The picture of the moment. The AI gets it when it comes soon, the draft whenever it comes (CTX-3.a). */
  #look(thread: Thread, surfaceId: string): void {
    const { needs, pictures } = this.#parts;
    if (!this.#parts.abilities().picture) return;
    const asked = { kind: "picture", remarkId: surfaceId, longSide: PICTURE_LONG_SIDE } as const;
    const came = needs.need(asked).then((evidence) => {
      if (evidence.kind === "picture")
        this.#shared.guard.run("picture.keep", () => pictures.keep(thread, evidence));
    });
    thread.soon = new Promise((resolve) => {
      const cancel = this.#shared.ports.timers.after(PICTURE_SOON_MS, resolve);
      void came.then(() => {
        cancel();
        resolve();
      });
    });
  }
}
