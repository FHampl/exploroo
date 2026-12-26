/** What the end of a delivery means for its draft: logged with a link, failed with the reason, or unclear. */
import type { Draft } from "@exploroo/protocol";
import type { CallOutcome } from "../ports.js";
import type { DeskOptions } from "./desk-ports.js";

const MAX_PROBLEM = 1000;
const MAX_LINK = 2000;

export type News = Pick<Draft, "status"> & Partial<Draft>;

interface Tried {
  draft: Draft | undefined;
  attempts: number;
  explain: DeskOptions["explain"] | undefined;
}

export function newsOf(outcome: CallOutcome, { draft, attempts, explain }: Tried): News {
  if (outcome.status === "done") {
    const link = outcome.link && outcome.link.length <= MAX_LINK ? { link: outcome.link } : {};
    return { status: "logged", ...link };
  }
  const count = attempts > 1 ? ` This was attempt ${attempts}.` : "";
  const cut = (text = outcome.problem) => text.slice(0, MAX_PROBLEM - count.length) + count;
  if (outcome.status === "unknown" || !draft) return { status: "unknown", problem: cut() };
  const { problem, refusal } = explain?.(draft, outcome) ?? {};
  return { status: "failed", problem: cut(problem), ...(refusal && { refusal }) };
}
