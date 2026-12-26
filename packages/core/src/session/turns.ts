/** One remark with the AI: streams its words, says them, asks once more when nothing came, and keeps the remark when it fails. */
import type { AiPrompt, Picture } from "../ports.js";
import type { AiRunner } from "./ai-runner.js";
import { type Ending, readReply, type Watched, watchTurn } from "./ai-stream.js";
import { forAi } from "./pictures.js";
import type { Job, Ran } from "./prompt-queue.js";
import type { Shared } from "./shared.js";
import type { Voice } from "./speak.js";
import { type Thread, wasSpoken } from "./threads.js";
import { SAYS, TELLS } from "./words.js";

const PICTURE_WITHIN_MS = 3000;

export interface LiveTurn extends Watched {
  remarkId: string;
  text: string;
  /** How often the AI was asked in this turn. */
  asked: number;
  /** Drafts, questions and proposals the hub took in this turn. */
  handed: number;
  /** Why the last thing handed in was refused, until something is taken. */
  refused: string | undefined;
  isAloud: boolean;
}

export interface TurnParts {
  ai: AiRunner;
  voice: Voice;
  thread(remarkId: string): Thread | undefined;
  /** `isKnown` when this AI has read the remark's earlier words. */
  cardFor(thread: Thread, isKnown: boolean): string;
  readPicture(pictureId: string): Promise<Picture | undefined>;
  /** Does the same remark wait in the queue again, with an answer that came meanwhile? */
  waitsAgain(remarkId: string): boolean;
  hasQuestion(remarkId: string): boolean;
  /** The remark is drafted or answered. It leaves the journal, and its evidence goes when no draft holds it. */
  settled(thread: Thread): void;
}

const isEmpty = (live: LiveTurn) =>
  live.handed === 0 && (live.text.trim() === "" || live.refused !== undefined);

export class Turns {
  readonly #shared: Shared;
  readonly #parts: TurnParts;
  #live: LiveTurn | undefined;
  /** Counts the stops of a session, so a remark that waited through one is not asked by mistake. */
  #stops = 0;

  constructor(shared: Shared, parts: TurnParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  /** The turn the AI is in now. What it hands in outside one is not taken. */
  get live(): LiveTurn | undefined {
    return this.#live?.stop.signal.aborted ? undefined : this.#live;
  }

  stop(why: "stopped" | "switched"): void {
    if (why === "stopped") this.#stops += 1;
    if (!this.#live) return;
    this.#live.why ??= why;
    this.#live.stop.abort();
  }

  async run(job: Job): Promise<Ran> {
    const thread = this.#parts.thread(job.remarkId);
    if (thread?.stage !== "queued") return "done";
    const stops = this.#stops;
    await thread.soon;
    if (thread.stage !== "queued" || stops !== this.#stops) return "done";
    const live = this.#begin(thread);
    const unwatch = watchTurn(this.#shared.ports, live);
    try {
      let ending = await this.#once(live, thread, job.note);
      if (ending.kind === "ended" && isEmpty(live)) {
        const { refused } = live;
        live.refused = undefined;
        if (live.text !== "") live.text = `${live.text.trimEnd()} `;
        const nudge = refused ? TELLS.nudgeRefused(thread.id, refused) : TELLS.nudge(thread.id);
        ending = await this.#once(live, thread, nudge);
      }
      return this.#finish(thread, live, ending);
    } finally {
      unwatch();
      this.#live = undefined;
    }
  }

  #begin(thread: Thread): LiveTurn {
    const { ports, settings } = this.#shared;
    const live: LiveTurn = {
      remarkId: thread.id,
      text: "",
      asked: 0,
      handed: 0,
      refused: undefined,
      touchedAt: ports.clock.now(),
      stop: new AbortController(),
      isAloud: wasSpoken(thread) && settings().reply.aloud,
    };
    this.#live = live;
    this.#parts.voice.begin(live.isAloud);
    return live;
  }

  async #once(live: LiveTurn, thread: Thread, note: string | undefined): Promise<Ending> {
    const ai = await this.#parts.ai.ensure(live.asked === 0);
    live.asked += 1;
    if (live.stop.signal.aborted) return { kind: "aborted" };
    if (!ai.ok) return { kind: "failed", problem: [ai.problem, ai.fix].filter(Boolean).join(" ") };
    const isKnown = thread.knownBy === ai.value;
    thread.knownBy = ai.value;
    // A note alone means nothing to an AI that was started since it read the remark.
    const withCard = note === undefined || !isKnown;
    const picture = withCard ? await this.#pictureOf(thread) : undefined;
    const card = [withCard ? this.#parts.cardFor(thread, isKnown) : "", note].filter(Boolean).join("\n\n");
    const prompt: AiPrompt = { remarkId: thread.id, card, ...(picture ? { picture } : {}) };
    live.touchedAt = this.#shared.ports.clock.now();
    const said = this.#shared.guard.attempt("ai.send", () => ai.value.send(prompt, live.stop.signal));
    if (!said) return { kind: "failed", problem: SAYS.ai.crashed };
    return readReply(this.#shared, said, { turn: live, words: (piece) => this.#words(live, piece) });
  }

  async #pictureOf(thread: Thread): Promise<Picture | undefined> {
    if (thread.fresh) return forAi(thread.fresh);
    const last = thread.pictures.at(-1);
    if (!last) return undefined;
    const read = () => this.#parts.readPicture(last.id);
    const kept = await this.#shared.guard.within("evidence.read", PICTURE_WITHIN_MS, read, undefined);
    return kept && forAi(kept);
  }

  /** The AI's words, shown as they come and said aloud for a spoken remark. Never anything a tool said. */
  #words(live: LiveTurn, piece: string): void {
    live.text += piece;
    if (live.text.trim() === "") return;
    this.#say(live, live.text, { final: false });
    this.#parts.voice.hear(live.text, false);
  }

  #say(live: LiveTurn, text: string, more: { final?: boolean; problem?: boolean }): void {
    const thread = this.#parts.thread(live.remarkId);
    if (!thread) return;
    const isAloud = live.isAloud && !more.problem;
    this.#shared.talk.exploroo({ id: thread.replyId, remarkId: thread.id, text, aloud: isAloud, ...more });
  }

  #finish(thread: Thread, live: LiveTurn, ending: Ending): Ran {
    // A session that stopped has dealt with its remarks itself.
    if (ending.kind === "aborted" && live.why === "stopped") return "done";
    // Another AI starts the remark anew, unless this one had handed something in already.
    if (ending.kind === "aborted" && live.why === "switched" && live.handed === 0) return "again";
    const problem = this.#problemOf(live, ending);
    if (problem !== undefined && live.handed === 0) this.#keep(thread, live, problem);
    else this.#settle(thread, live, problem === undefined ? "" : SAYS.ai.stoppedEarly);
    this.#shared.touch();
    return "done";
  }

  #problemOf(live: LiveTurn, ending: Ending): string | undefined {
    if (ending.kind === "failed") return ending.problem;
    if (ending.kind === "aborted") return live.why === "late" ? SAYS.ai.late : SAYS.ai.switched;
    if (!isEmpty(live)) return undefined;
    return live.refused === undefined ? SAYS.ai.nothing : SAYS.ai.refused;
  }

  /** The remark stays, the panel says what is wrong, and a retry is offered (CHO-1.d). */
  #keep(thread: Thread, live: LiveTurn, problem: string): void {
    this.#shared.log.note("remark.kept");
    if (this.#parts.waitsAgain(thread.id)) return;
    thread.fresh = undefined;
    thread.stage = "kept";
    this.#say(live, `${problem} ${SAYS.kept}`, { problem: true });
  }

  #settle(thread: Thread, live: LiveTurn, note: string): void {
    this.#parts.voice.hear(live.text, true);
    const text = [live.text.trim(), note].filter(Boolean).join(" ");
    // A retry left "Trying again." in the reply. It must not stay when the AI drafts without a word.
    const shown = text || (this.#shared.talk.has(thread.replyId) ? SAYS.ai.handedIn : "");
    if (shown) this.#say(live, shown, {});
    if (this.#parts.waitsAgain(thread.id)) return;
    thread.fresh = undefined;
    thread.stage = this.#parts.hasQuestion(thread.id) ? "asking" : "done";
    if (thread.stage === "done") this.#parts.settled(thread);
  }
}
