/** Undelivered remarks and drafts, one line for each change, so a crash loses nothing. Empty means no file. */
import { inTurn } from "@exploroo/core";
import { z } from "zod";
import { appendTo, readText, remove, removeCutOff, writeWhole } from "../platform/index.js";

export interface Journal<T> {
  /** What is open, in the order it was first written. Right after opening, what the last run left. */
  all(): T[];
  /** Lines that could not be read, besides a half-written last one. Tell the person when it is not zero. */
  readonly damaged: number;
  /** Resolves when the value is safely on disk. A later value for the same id replaces it. */
  put(id: string, value: T): Promise<void>;
  /** For delivered and dismissed ones. */
  remove(id: string): Promise<void>;
}

const MAX_FILE = 200_000_000;
/** Old lines are cleared away when they take more room than this. */
const CLEAR_ABOVE = 2_000_000;
const Line = z.union([
  z.strictObject({ id: z.string(), value: z.json() }),
  z.strictObject({ id: z.string(), gone: z.literal(true) }),
]);

type Change<T> = { id: string; value?: T };

/** `undefined` for a line that is not a change of this journal. A change without a value is a removal. */
function parseLine<T>(line: string, shape: z.ZodType<T>): Change<T> | undefined {
  try {
    const entry = Line.parse(JSON.parse(line));
    return "gone" in entry ? { id: entry.id } : { id: entry.id, value: shape.parse(entry.value) };
  } catch {
    return undefined;
  }
}

function replay<T>(text: string, shape: z.ZodType<T>): { open: Map<string, T>; damaged: number } {
  const open = new Map<string, T>();
  const lines = text.split("\n");
  // Every whole line ends with a line break, so what follows the last one was cut off by a crash.
  const cutOff = parseLine(lines.pop() ?? "", shape);
  const whole = lines.filter((line) => line !== "").map((line) => parseLine(line, shape));
  for (const change of [...whole, cutOff]) {
    if (change?.value !== undefined) open.set(change.id, change.value);
    else if (change) open.delete(change.id);
  }
  return { open, damaged: whole.filter((change) => !change).length };
}

const lineOf = (id: string, value: unknown) => `${JSON.stringify({ id, value })}\n`;

/** One hub at a time may use a journal file. */
export async function openJournal<T>(file: string, shape: z.ZodType<T>): Promise<Journal<T>> {
  await Promise.all([removeCutOff(file), removeCutOff(`${file}.damaged`)]);
  const text = (await readText(file, MAX_FILE)) ?? "";
  const { open, damaged } = replay(text, shape);
  const lines = new Map([...open].map(([id, value]) => [id, lineOf(id, value)]));
  const next = inTurn();
  let written = 0;
  let broken = false;

  const rewrite = async () => {
    const whole = [...lines.values()].join("");
    if (whole === "") await remove(file);
    else await writeWhole(file, whole);
    written = whole.length;
    broken = false;
  };
  const add = async (line: string) => {
    const live = [...lines.values()].reduce((sum, one) => sum + one.length, 0);
    // After a failed append the file may end in half a line, and the next one would be lost with it.
    if (broken || live === 0 || written === 0 || written + line.length > live * 2 + CLEAR_ABOVE)
      return rewrite();
    broken = true;
    await appendTo(file, line);
    broken = false;
    written += line.length;
  };

  if (damaged > 0) await writeWhole(`${file}.damaged`, text);
  if (text !== "") await rewrite();
  return {
    all: () => [...open.values()],
    damaged,
    put: (id, value) =>
      next(async () => {
        const line = lineOf(id, value);
        lines.set(id, line);
        open.set(id, value);
        await add(line);
      }),
    remove: (id) =>
      next(async () => {
        open.delete(id);
        if (lines.delete(id)) await add(`${JSON.stringify({ id, gone: true })}\n`);
        // Nothing stays on disk once everything is delivered, the copy of a damaged file included.
        if (lines.size === 0) await remove(`${file}.damaged`);
      }),
  };
}
