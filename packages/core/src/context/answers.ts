/** Answers the AI's reading tools in text. Pictures are answered by the hub, which holds them. */
import type { Abilities, Target, ToolInput } from "@exploroo/protocol";
import type { ToolAnswer } from "../ports.js";
import { type Facts, factsWith, linesAsData } from "./as-data.js";
import { ago, bareAddress, describeAround, describeMark, describeStep, describeTrouble } from "./describe.js";
import type { JourneyLog } from "./journey-log.js";
import type { Remark } from "./remark-recorder.js";
import { estimateTokens } from "./text.js";

export type ReadName = "get_journey" | "get_errors" | "get_element" | "get_page_outline";

/** What the hub has gathered before it answers. Nothing here is fetched. */
export interface ReadContext {
  log: Pick<JourneyLog, "steps" | "count" | "recentTrouble">;
  abilities: Abilities;
  now: number;
  /** The remark that the input names, when there is one. */
  remark?: Remark;
  /** The marked element as the surface sees it now, with attributes and styles. */
  element?: Target;
  outline?: string[];
  /** Why the surface could not answer. */
  missing?: string;
  /** The person's own strings to hide. */
  mask?: string[];
}

type Reader<N extends ReadName> = (input: ToolInput<N>, context: ReadContext, facts: Facts) => ToolAnswer;

const OUTLINE_TOKENS = 4000;
const MOST_DETAILS = 40;

const say = (text: string): ToolAnswer => ({ ok: true, text });
const refuse = (text: string): ToolAnswer => ({ ok: false, text });

const journey: Reader<"get_journey"> = ({ from, count }, { log, now }, facts) => {
  if (log.count === 0) return say("No steps yet.");
  const steps = log.steps(from, count);
  if (steps.length === 0)
    return refuse(`There are ${log.count} steps, numbered from 0. Ask from a lower one.`);
  const rows = steps.map((step, index) => {
    const address = facts.data("on", bareAddress(step.place.address), 40);
    return `${from + index}. ${describeStep(step, facts, 60)} ${address}, ${ago(step.at, now)}`;
  });
  return say(
    [`Steps ${from} to ${from + steps.length - 1} of ${log.count}, oldest first:`, ...rows].join("\n"),
  );
};

const errors: Reader<"get_errors"> = ({ count }, { log, abilities, now }, facts) => {
  if (!abilities.console && !abilities.network)
    return refuse("This app does not let Exploroo see its errors.");
  const trouble = log.recentTrouble(count);
  if (trouble.length === 0) return say("No errors and no failed requests were seen.");
  const rows = trouble.map((one) => `- ${describeTrouble(one, facts, 200)}, ${ago(one.at, now)}`);
  return say(["Newest first:", ...rows].join("\n"));
};

function details(label: string, values: Record<string, string> | undefined, facts: Facts): string[] {
  const all = Object.entries(values ?? {});
  if (all.length === 0) return [];
  // Name and value are masked together, so that `token: abc` is seen as the pair it is.
  const rows = all.slice(0, MOST_DETAILS).map(([name, value]) => facts.data("-", `${name}: ${value}`, 100));
  const more = all.length > MOST_DETAILS ? [`- ${all.length - MOST_DETAILS} more left out`] : [];
  return [`${label}:`, ...rows, ...more];
}

const element: Reader<"get_element"> = ({ mark }, { remark, element: fresh, missing }, facts) => {
  if (!remark) return refuse("No remark has this id. Use the id from the card.");
  const { marks } = remark.words;
  const marked = marks.find((one) => one.number === mark);
  if (!marked) {
    const numbers = marks.map((one) => `[${one.number}]`).join(", ");
    return refuse(numbers ? `This remark has only ${numbers}.` : "This remark has no marks.");
  }
  const target = fresh ?? marked.target;
  const limits = { name: 100, selector: 100, state: 60, around: 0, position: true };
  const rows = [
    describeMark({ ...marked, target }, facts, limits),
    ...describeAround(target, facts, 100),
    target.testId ? facts.data("test id", target.testId, 60) : "",
    ...details("Attributes", target.attributes, facts),
    ...details("Styles", target.styles, facts),
    fresh ? "" : facts.data("As it was when marked. Nothing newer:", missing || "the app did not answer", 60),
  ];
  return say(rows.filter(Boolean).join("\n"));
};

const outline: Reader<"get_page_outline"> = (_, { outline: lines, abilities, missing }, facts) => {
  if (!abilities.outline) return refuse("This app has no outline to read.");
  if (!lines) return refuse(facts.data("The outline could not be read:", missing || "no answer", 60));
  if (lines.length === 0) return say("The page shows nothing that has a name.");
  const kept: string[] = [];
  let left = OUTLINE_TOKENS;
  for (const line of lines) {
    const safe = (/^ {0,40}/.exec(line)?.[0] ?? "") + facts.plain(line);
    left -= estimateTokens(safe) + 1;
    if (left < 0) break;
    kept.push(safe);
  }
  const more = kept.length < lines.length ? `\n${lines.length - kept.length} more lines left out.` : "";
  return say(linesAsData("Outline", kept) + more);
};

const READERS: { [N in ReadName]: Reader<N> } = {
  get_journey: journey,
  get_errors: errors,
  get_element: element,
  get_page_outline: outline,
};

export function answerRead<N extends ReadName>(
  name: N,
  input: ToolInput<N>,
  context: ReadContext,
): ToolAnswer {
  const read: Reader<N> = READERS[name];
  return read(input, context, factsWith(context.mask ?? []));
}
