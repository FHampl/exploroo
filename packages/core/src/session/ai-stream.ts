/** Reads what an AI says in one turn, and stops reading the moment the turn is stopped or takes too long. */
import type { AiEvent, Clock } from "../ports.js";
import type { Timers } from "./ports.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

/** Backstops. An adapter has shorter limits of its own and says more exactly what is wrong. */
const SILENT_MS = 120_000;
const WHOLE_TURN_MS = 600_000;

export type Ending = { kind: "ended" | "aborted" } | { kind: "failed"; problem: string };

export interface Watched {
  /** When the AI was last heard from. */
  touchedAt: number;
  stop: AbortController;
  /** Set by whoever stopped the turn. */
  why?: "late" | "stopped" | "switched";
}

/** Ends a turn in which nothing was heard from the AI for too long, or that never ends. Gives the way to call it off. */
export function watchTurn({ clock, timers }: { clock: Clock; timers: Timers }, turn: Watched): () => void {
  const tooLate = () => {
    turn.why ??= "late";
    turn.stop.abort();
  };
  let cancelQuiet = () => {};
  const check = () => {
    const quiet = clock.now() - turn.touchedAt;
    if (quiet >= SILENT_MS) tooLate();
    else cancelQuiet = timers.after(SILENT_MS - quiet, check);
  };
  cancelQuiet = timers.after(SILENT_MS, check);
  const cancelWhole = timers.after(WHOLE_TURN_MS, tooLate);
  return () => {
    cancelQuiet();
    cancelWhole();
  };
}

type Next = IteratorResult<AiEvent> | "aborted" | "crashed";

function nextOf(shared: Shared, events: AsyncIterator<AiEvent>, signal: AbortSignal): Promise<Next> {
  if (signal.aborted) return Promise.resolve("aborted");
  return new Promise((resolve) => {
    const onAbort = () => resolve("aborted");
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve()
      .then(() => events.next())
      .then(resolve, (error: unknown) => {
        shared.log.problem("ai.event", error);
        resolve("crashed");
      })
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
}

export interface Listening {
  turn: Watched;
  /** A piece of the AI's own text. */
  words(piece: string): void;
}

/** `said` is what `AiAdapter.send` gave. An AI that never ends is left behind, and what it says later is not read. */
export async function readReply(
  shared: Shared,
  said: AsyncIterable<AiEvent>,
  to: Listening,
): Promise<Ending> {
  const { signal } = to.turn.stop;
  const events = shared.guard.attempt("ai.read", () => said[Symbol.asyncIterator]());
  if (!events) return { kind: "failed", problem: SAYS.ai.crashed };
  try {
    for (;;) {
      const next = await nextOf(shared, events, signal);
      if (next === "aborted") return { kind: "aborted" };
      if (next === "crashed") return { kind: "failed", problem: SAYS.ai.crashed };
      if (next.done) return { kind: "ended" };
      to.turn.touchedAt = shared.ports.clock.now();
      const event = next.value;
      if (event.type === "failed") {
        return { kind: "failed", problem: [event.problem, event.fix].filter(Boolean).join(" ") };
      }
      to.words(event.text);
    }
  } finally {
    void Promise.resolve()
      .then(() => events.return?.())
      .catch(() => undefined);
  }
}
