/** Remembers which destinations an issue has gone to, as fingerprints, so only a first issue shows its exact call. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { readText, writeWhole } from "../platform/index.js";
import { inTurn } from "../storage/in-turn.js";

const Known = z.array(z.string().regex(/^[0-9a-f]{64}$/));
const MOST = 500;

export function deliveredBefore(file: string) {
  const next = inTurn();
  const keyOf = (key: string) => createHash("sha256").update(key).digest("hex");
  /** A file that cannot be read only means that the exact call is shown once more. */
  const read = async () => {
    try {
      return Known.parse(JSON.parse((await readText(file, 1_000_000)) ?? "[]"));
    } catch {
      return [];
    }
  };
  return {
    has: (key: string) => next(async () => (await read()).includes(keyOf(key))),
    note: (key: string) =>
      next(async () => {
        const known = await read();
        const mine = keyOf(key);
        if (!known.includes(mine)) await writeWhole(file, JSON.stringify([...known, mine].slice(-MOST)));
      }),
  };
}
