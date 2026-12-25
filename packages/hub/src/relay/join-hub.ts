/** Finds the hub and gets in, starting it first when none runs, and in place of one from before an update. */
import { setTimeout as pause } from "node:timers/promises";
import { joinLocalSocket, type LocalLine } from "../platform/local-socket.js";
import { askToEnd, isRunning } from "../platform/processes.js";
import { Refusal } from "../platform/refusal.js";
import { type Door, findDoors, MAKE_ROOM } from "./door.js";

export interface Search {
  /** Where the hub puts its door. */
  folder: string;
  /** Starts a hub. A second one sees the first and ends by itself. */
  start(): Promise<void>;
  /** When this relay was built. A hub that is older makes room for a new one. */
  builtAt: number;
  withinMs?: number;
}

const LOOK_EVERY_MS = 25;
/** A hub that is starting or closing on a busy machine gets this long before another is started. */
const PATIENCE_MS = 4000;

/** Older hubs that were asked to leave, by process number, and when. */
type Asked = Map<number, number>;

/** One that has not left by now still sends an issue. It is used until it ends. */
const isLeaving = (asked: Asked, { pid }: Door) =>
  Date.now() - (asked.get(pid) ?? Number.NEGATIVE_INFINITY) < PATIENCE_MS;

/** It let this relay in, so the process number is a hub's and not another program's. */
async function askToLeave(door: Door, line: LocalLine): Promise<void> {
  if (door.builtAt === undefined) askToEnd(door.pid);
  else await line.send(MAKE_ROOM).catch(() => undefined);
  line.close();
}

/** Knocks at every door a running hub has. */
async function knock(
  folder: string,
  asked: Asked,
): Promise<{ line?: LocalLine; door?: Door; isAnyone: boolean }> {
  const running = (await findDoors(folder)).flatMap(({ door }) =>
    door && isRunning(door.pid) ? [door] : [],
  );
  for (const door of running) {
    if (!door.token || isLeaving(asked, door)) continue;
    // Refused when another relay was faster. The hub writes a new token at once.
    const line = await joinLocalSocket(door.address, door.token).catch(() => undefined);
    if (line) return { line, door, isAnyone: true };
  }
  return { isAnyone: running.length > 0 };
}

/** In, unless the hub is older than this relay. That one is asked once to make room. */
async function enter({ folder, builtAt }: Search, asked: Asked) {
  const { line, door, isAnyone } = await knock(folder, asked);
  if (!line || !door) return { isAnyone };
  const isOld = (door.builtAt ?? 0) < builtAt;
  if (isOld && !asked.has(door.pid)) {
    asked.set(door.pid, Date.now());
    await askToLeave(door, line);
    return { isAnyone };
  }
  return { line, isAnyone };
}

export async function joinHub(search: Search): Promise<LocalLine> {
  const until = Date.now() + (search.withinMs ?? 20_000);
  const asked: Asked = new Map();
  let startedAt = Number.NEGATIVE_INFINITY;
  let seenSince: number | undefined;
  while (Date.now() < until) {
    const { line, isAnyone } = await enter(search, asked);
    if (line) return line;
    seenSince = isAnyone ? (seenSince ?? Date.now()) : undefined;
    if (Date.now() >= Math.max(startedAt, seenSince ?? startedAt) + PATIENCE_MS) {
      startedAt = Date.now();
      await search.start();
    }
    await pause(LOOK_EVERY_MS * (1 + Math.random()));
  }
  throw new Refusal("Exploroo did not start.", "Run exploroo doctor in a terminal to see why.");
}
