/** Finds the hub and gets in, starting it first when none runs. */
import { setTimeout as pause } from "node:timers/promises";
import { joinLocalSocket, type LocalLine } from "../platform/local-socket.js";
import { isRunning } from "../platform/processes.js";
import { Refusal } from "../platform/refusal.js";
import { findDoors } from "./door.js";

export interface Search {
  /** Where the hub puts its door. */
  folder: string;
  /** Starts a hub. A second one sees the first and ends by itself. */
  start(): Promise<void>;
  withinMs?: number;
}

const LOOK_EVERY_MS = 25;
/** A hub that is starting or closing on a busy machine gets this long before another is started. */
const PATIENCE_MS = 4000;

/** Knocks at every door a running hub has. */
async function knock(folder: string): Promise<{ line?: LocalLine; isAnyone: boolean }> {
  const running = (await findDoors(folder)).flatMap(({ door }) =>
    door && isRunning(door.pid) ? [door] : [],
  );
  for (const { address, token } of running) {
    // Refused when another relay was faster. The hub writes a new token at once.
    const line = token ? await joinLocalSocket(address, token).catch(() => undefined) : undefined;
    if (line) return { line, isAnyone: true };
  }
  return { isAnyone: running.length > 0 };
}

export async function joinHub({ folder, start, withinMs = 20_000 }: Search): Promise<LocalLine> {
  const until = Date.now() + withinMs;
  let startedAt = Number.NEGATIVE_INFINITY;
  let seenSince: number | undefined;
  while (Date.now() < until) {
    const { line, isAnyone } = await knock(folder);
    if (line) return line;
    seenSince = isAnyone ? (seenSince ?? Date.now()) : undefined;
    if (Date.now() >= Math.max(startedAt, seenSince ?? startedAt) + PATIENCE_MS) {
      startedAt = Date.now();
      await start();
    }
    await pause(LOOK_EVERY_MS * (1 + Math.random()));
  }
  throw new Refusal("Exploroo did not start.", "Run exploroo doctor in a terminal to see why.");
}
