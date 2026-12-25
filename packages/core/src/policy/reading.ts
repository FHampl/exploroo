/** A gate for a session that may look things up at one connector and do nothing else there. */
import type { GateRequest, Verdict } from "./requests.js";

const READS = new Set(["get", "list", "search", "find", "read", "fetch", "lookup", "describe"]);
const WRITES = new Set(
  `add append apply approve archive assign attach cancel clear close comment convert copy create delete deploy
disable duplicate edit enable execute generate import insert install invite log make mark merge modify move notify open
patch perform post publish push put remove rename reopen reply replace request reset resolve restore revoke run save
schedule send set share start stop submit subscribe sync transition trigger update upload upsert write`.split(
    /\s+/,
  ),
);

/** `getIssue`, `tracker_get_issue` and `list-projects` in small words. */
const wordsOf = (tool: string) =>
  tool
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z\d]+/);

/** Only its name is there to judge by, because a tool may claim anything about itself. In doubt it is no. */
export function onlyReads(tool: string): boolean {
  const words = wordsOf(tool);
  return words.some((word) => READS.has(word)) && !words.some((word) => WRITES.has(word));
}

/** Looks up at `server`, `most` times. Like the gate, it denies whatever it does not know. */
export class ReadingGate {
  readonly #server: string;
  #left: number;

  constructor(server: string, most: number) {
    this.#server = server;
    this.#left = most;
  }

  decide(request: GateRequest): Verdict {
    if (request.kind !== "agent-tool" || request.server !== this.#server || !onlyReads(request.tool))
      return { verdict: "deny", why: "This session only looks things up at one connector." };
    if (this.#left <= 0) return { verdict: "deny", why: "It has looked up enough." };
    this.#left--;
    return { verdict: "allow", why: "It only reads." };
  }
}
