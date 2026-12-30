/** Compares every call an agent made with the one that was approved, and says truthfully what came of it. */
import { isDeepStrictEqual } from "node:util";
import type { CallOutcome, ConnectorCall } from "@exploroo/core";
import { findIssue } from "../../destinations/find-issue.js";
import { findLink } from "../../destinations/find-link.js";
import { type AboutCall, dataIn, lookThere, MAX_ANSWER, readableText } from "../../destinations/mcp-call.js";
import type { Followed } from "./tool-calls.js";

const SHOWN = 200;
const LISTED = 3;
/** Around an answer that the agent gave itself, such as for a tool it does not have. */
const AGENT_TAG = /<\/?tool_use_error>/g;

export const refused = (problem: string): CallOutcome => ({ status: "refused", problem });
export const unknown = (problem: string, about: AboutCall): CallOutcome => ({
  status: "unknown",
  problem: `${problem} ${lookThere(about)}`,
});

/** Texts and data in whatever an agent passes on as a tool's output. */
function readOutput(output: unknown): { texts: string[]; data: unknown } {
  const texts: string[] = [];
  const visit = (value: unknown, depth: number): void => {
    if (typeof value === "string") texts.push(value);
    if (typeof value !== "object" || value === null || depth > 5) return;
    if ("text" in value && typeof value.text === "string") texts.push(value.text);
    else for (const inner of Object.values(value)) visit(inner, depth + 1);
  };
  visit(typeof output === "string" ? output : contentOf(output), 0);
  return { texts, data: output };
}

function contentOf(output: unknown): unknown {
  if (typeof output !== "object" || output === null) return undefined;
  if ("result" in output && output.result) return contentOf(output.result);
  if ("error" in output && output.error) return output.error;
  return "content" in output ? output.content : output;
}

function structuredIn(output: unknown): unknown {
  if (typeof output !== "object" || output === null) return undefined;
  if ("result" in output && output.result) return structuredIn(output.result);
  return "structuredContent" in output ? (output.structuredContent ?? undefined) : undefined;
}

/** Did the connector itself answer with a refusal? A lost connection looks like a failed call too. */
function wasAnswered(texts: string[]): boolean {
  const said = texts.join(" ");
  return (
    said !== "" &&
    !/time[d ]*out|timeout|connection|disconnected|closed|abort|cancel|transport|-3200\d/i.test(said)
  );
}

function outcomeOf({ ended, output }: Followed, approved: ConnectorCall): CallOutcome | undefined {
  if (!ended) return undefined;
  const { texts, data } = readOutput(output);
  const whole = texts.join("\n").replace(AGENT_TAG, "");
  const says = readableText(whole);
  if (ended === "failed") {
    return wasAnswered(texts)
      ? { status: "refused", problem: says, answer: readableText(whole, [], MAX_ANSWER) }
      : unknown("The call left, but no clear answer came back.", approved);
  }
  if (approved.step) return { status: "done", says: "", data: dataIn(structuredIn(data), texts) };
  const link = findLink(data, texts, approved.fields);
  const issue = findIssue(data, texts, link);
  return { status: "done", says, ...(link ? { link } : {}), ...(issue ? { issue } : {}) };
}

function isIssueTool({ call: seen }: Followed, { settings, tool }: ConnectorCall): boolean {
  return seen?.server === settings.serverName && seen?.tool === tool;
}

/** Did it leave, or may it have? A refused call that ended well was run all the same. */
function hasRun(one: Followed, approved: ConnectorCall): boolean {
  if (one.verdict === "allowed") return true;
  if (one.verdict === "refused") return one.ended === "completed";
  // The agent's own helpers, such as its search for tools, reach no connector.
  if (one.call?.server === "built-in") return false;
  return one.ended === "completed" || isIssueTool(one, approved);
}

const short = (text: string) => (text.length > SHOWN ? `${text.slice(0, SHOWN)}…` : text);

/** What is known about a call that nobody approved. */
function described({ call, ended, output }: Followed, isUpload: boolean): string {
  const what = call
    ? `${call.tool} of ${call.server} with ${short(JSON.stringify(call.fields) ?? "nothing")}`
    : "a tool it did not name";
  const said = short(readableText(readOutput(output).texts.join(" ")));
  if (!ended) return `${what}, with no answer so far`;
  // Such an answer can hold an upload link, which is as good as a key.
  if (isUpload) return what;
  return said ? `${what}, answered: ${said}` : what;
}

function withoutApproval(extra: Followed[], sent: CallOutcome | undefined, isUpload: boolean): CallOutcome {
  const times = extra.length === 1 ? "a call" : `${extra.length} calls`;
  const list = extra
    .slice(0, LISTED)
    .map((one) => described(one, isUpload))
    .join("; ");
  const link = sent?.status === "done" && sent.link ? `: ${sent.link}` : "";
  const approved = sent?.status === "done" ? ` The issue you approved was sent as well${link}.` : "";
  return {
    status: "unknown",
    problem: `Your agent made ${times} without your approval: ${list}.${approved} Look there and undo what you do not want before you approve anything again.`,
  };
}

export interface Seen {
  /** `undefined` while nothing has left. */
  outcome: CallOutcome | undefined;
  /** The approved call was let through, has its answer, and is alone. */
  finished: boolean;
  /** Something ran unasked, so nothing more may be let through. */
  unasked: boolean;
}

export function whatRan(calls: Followed[], approved: ConnectorCall): Seen {
  const ran = calls.filter((one) => hasRun(one, approved));
  const fits = (one: Followed) =>
    one.verdict !== "refused" &&
    isIssueTool(one, approved) &&
    isDeepStrictEqual(one.call?.fields, approved.fields);
  const match = ran.find((one) => one.verdict === "allowed" && fits(one)) ?? ran.find(fits);
  const extra = ran.filter((one) => one !== match);
  const sent =
    match && (outcomeOf(match, approved) ?? unknown("The call left, but no answer came back.", approved));
  return {
    outcome: extra.length > 0 ? withoutApproval(extra, sent, approved.step !== undefined) : sent,
    finished: extra.length === 0 && match?.verdict === "allowed" && match.ended !== undefined,
    unasked: ran.some(({ verdict, ended }) => verdict !== "allowed" && ended !== undefined),
  };
}
