/** A small log for finding faults. It takes fixed event names, numbers and codes, so words and secrets cannot get in. */
import { join } from "node:path";
import { appendTo, fileSize, makePrivateFolder, moveFile } from "./files.js";
import { codeOf } from "./refusal.js";

export type Fact = number | boolean | string;

export interface Log {
  /** `event` is a fixed name such as `delivery.refused`. Never build it from outside text. */
  note(event: string, facts?: Record<string, Fact>): void;
  /** Keeps the kind and code of an error, never its message, which can quote a remark or a key. */
  problem(event: string, error: unknown): void;
  /** Resolves when everything noted so far is on disk. */
  settled(): Promise<void>;
}

const MAX_BYTES = 500_000;
const EVENT = /^[a-z][a-z0-9.-]{0,59}$/;
const FACT_NAME = /^[a-z][A-Za-z0-9]{0,29}$/;
/** An id from the settings, a system code such as ENOSPC, or the name of an error. Keys and tokens mix all three. */
const CODE = /^(?:[a-z][a-z0-9-]{0,40}|[A-Z][A-Z0-9_]{0,40}|[A-Z][A-Za-z]{0,30})$/;
const LEFT_OUT = "(left out)";

function safe(value: Fact): Fact {
  if (typeof value !== "string") return value;
  const digits = value.replace(/\D/g, "").length;
  return CODE.test(value) && digits <= 4 ? value : LEFT_OUT;
}

function lineFor(event: string, facts: Record<string, Fact>): string {
  const kept = Object.entries(facts)
    .filter(([name]) => FACT_NAME.test(name))
    .map(([name, value]) => [name, safe(value)]);
  const name = EVENT.test(event) ? event : LEFT_OUT;
  return `${JSON.stringify({ at: new Date().toISOString(), event: name, ...Object.fromEntries(kept) })}\n`;
}

/** Two files of half a megabyte at most. A log that cannot be written never stops the work. */
export function createLog(folder: string): Log {
  const current = join(folder, "hub.log");
  let last: Promise<void> = Promise.resolve();
  const write = async (line: string) => {
    await makePrivateFolder(folder);
    if ((await fileSize(current)) > MAX_BYTES) await moveFile(current, join(folder, "hub.old.log"));
    await appendTo(current, line);
  };
  const note = (event: string, facts: Record<string, Fact> = {}) => {
    const line = lineFor(event, facts);
    last = last.then(() => write(line)).catch(() => {});
  };
  return {
    note,
    problem: (event, error) =>
      note(event, {
        kind: error instanceof Error ? error.name : typeof error,
        code: codeOf(error) ?? "none",
      }),
    settled: () => last,
  };
}
