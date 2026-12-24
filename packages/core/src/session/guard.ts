/** Calls into the outside safely: a port that throws or never answers cannot stop the engine. */
import type { SessionLog, Timers } from "./ports.js";

export interface Guard {
  /** Runs something that may throw. Notes the failure and goes on with nothing. */
  attempt<T>(event: string, run: () => T): T | undefined;
  /** The work's value, or `late` when it failed or did not come in time. */
  within<T, L>(event: string, ms: number, work: () => Promise<T>, late: L): Promise<T | L>;
  /** Starts work nobody waits for. Its failure is noted and goes no further. */
  run(event: string, work: () => Promise<unknown>): void;
}

/** A log that cannot be written never stops the work. */
export function quietLog(log: SessionLog): SessionLog {
  const quietly = (write: () => void) => {
    try {
      write();
    } catch {
      // Nothing can be told to anyone about a log that fails.
    }
  };
  return {
    note: (event, facts) => quietly(() => log.note(event, facts)),
    problem: (event, error) => quietly(() => log.problem(event, error)),
  };
}

export function createGuard(timers: Timers, log: SessionLog): Guard {
  const attempt = <T>(event: string, run: () => T): T | undefined => {
    try {
      return run();
    } catch (error) {
      log.problem(event, error);
      return undefined;
    }
  };
  const within = <T, L>(event: string, ms: number, work: () => Promise<T>, late: L): Promise<T | L> =>
    new Promise((resolve) => {
      const cancel = timers.after(ms, () => {
        log.note(event, { late: true });
        resolve(late);
      });
      const failed = (error: unknown) => {
        cancel();
        log.problem(event, error);
        resolve(late);
      };
      const done = (value: T) => {
        cancel();
        resolve(value);
      };
      try {
        work().then(done, failed);
      } catch (error) {
        failed(error);
      }
    });
  const run = (event: string, work: () => Promise<unknown>) => {
    try {
      work().catch((error: unknown) => log.problem(event, error));
    } catch (error) {
      log.problem(event, error);
    }
  };
  return { attempt, within, run };
}

/** One piece of work after the other, in the order asked. A failure does not stop the ones behind it. */
export function inTurn(): <T>(work: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const next = last.then(work, work);
    last = next.catch(() => undefined);
    return next;
  };
}
