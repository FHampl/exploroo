/** Makes a complete draft from what the AI handed in and what the engine knows about the remark (ISS-2.a). */
import type { Draft, DraftText, Settings, Step, ToolInput, Trouble } from "@exploroo/protocol";
import { isRecord } from "../policy/same-json.js";
import { joinWords, onlyMarks } from "./mark-numbers.js";
import type { Thread } from "./threads.js";
import { SAYS } from "./words.js";

type Handed = ToolInput<"submit_issue_draft">;

/** A draft before it knows where it goes. */
export type Undressed = Omit<Draft, "destination" | "staysBehind" | "preview" | "firstHere" | "fingerprint">;

const MOST_STEPS = 15;
const MOST_LABELS = 10;
const MOST_TROUBLE = 50;
const MOST_PICTURES = 10;

const unique = <T>(items: readonly T[]) => [...new Set(items)];

function stepWords(step: Step): string {
  const { kind, place, target } = step;
  if (kind === "open" || kind === "navigate") {
    return `${kind === "open" ? "Open" : "Go to"} ${place.title.trim() || place.address}`;
  }
  const action = { click: "Click", change: "Change", submit: "Submit" }[kind];
  if (!target) return action;
  return `${action} ${target.role} ${target.name ? `"${target.name}"` : "without a name"}`.slice(0, 500);
}

/** The newest steps of the path, for a draft whose AI named none. */
export const stepsFrom = (path: readonly Step[]) => path.slice(-MOST_STEPS).map(stepWords);

/**
 * Priority and labels come from the settings unless the AI names them. The tool's schema fills in a default,
 * so only the raw input shows what the AI really said.
 */
export function textFor(input: Handed, raw: unknown, settings: Settings, before?: Draft): DraftText {
  const { kind, title, happened, expected } = input;
  const said = (name: string) => isRecord(raw) && Object.hasOwn(raw, name);
  const usual = before?.text ?? {
    priority: settings.issue.priority[kind],
    labels: [],
    steps: [],
  };
  const labels = unique([...settings.issue.labels[kind], ...(said("labels") ? input.labels : usual.labels)]);
  return {
    kind,
    title,
    happened,
    expected,
    steps: input.steps.length > 0 ? input.steps : usual.steps,
    priority: said("priority") ? input.priority : usual.priority,
    labels: labels.slice(0, MOST_LABELS),
  };
}

function sameTrouble(a: Trouble, b: Trouble): boolean {
  return a.at === b.at && a.kind === b.kind && a.message === b.message;
}

export function joinTrouble(before: readonly Trouble[], added: readonly Trouble[]): Trouble[] {
  const more = added.filter((one) => !before.some((known) => sameTrouble(known, one)));
  return [...before, ...more].slice(-MOST_TROUBLE);
}

export function joinPictures(before: Draft["pictures"], added: Draft["pictures"]): Draft["pictures"] {
  const more = added.filter((one) => !before.some((known) => known.id === one.id));
  return [...before, ...more].slice(0, MOST_PICTURES);
}

export function freshDraft(id: string, thread: Thread, text: DraftText, marks: readonly number[]): Undressed {
  const [first] = thread.said;
  if (!first) throw new Error("A remark without words was drafted.");
  const steps = text.steps.length > 0 ? text.steps : stepsFrom(thread.path);
  return {
    id,
    remarkIds: [thread.id],
    text: { ...text, steps },
    words: thread.said.map(({ remark }) => onlyMarks(remark.words, marks)),
    place: first.remark.place,
    path: thread.path,
    trouble: thread.trouble,
    pictures: thread.pictures.slice(0, MOST_PICTURES),
    status: "waiting",
  };
}

/** The waiting draft with the new text. The words that corrected it are kept beside the first ones (ISS-3.a). */
export function correctedDraft(
  before: Draft,
  thread: Thread,
  text: DraftText,
  marks: readonly number[],
): Undressed {
  const isSameRemark = before.remarkIds.includes(thread.id);
  const added = thread.said.map(({ remark }) => onlyMarks(remark.words, marks));
  return {
    id: before.id,
    remarkIds: unique([...before.remarkIds, thread.id]),
    text,
    words: isSameRemark ? before.words : joinWords(before.words, added),
    place: before.place,
    path: before.path,
    trouble: joinTrouble(before.trouble, thread.trouble),
    pictures: joinPictures(before.pictures, thread.pictures),
    status: before.status,
  };
}

/** Says in the tracker what it is, so whoever finds it there knows that it can go. */
export function testDraft(id: string, place: Draft["place"]): Undressed {
  const { title, happened, words } = SAYS.testIssue;
  return {
    id,
    remarkIds: [`test-${id}`],
    text: { kind: "bug", title, happened, expected: "", steps: [], priority: "low", labels: [] },
    words: [{ text: words, spoken: false, marks: [] }],
    place,
    path: [],
    trouble: [],
    pictures: [],
    status: "waiting",
    isTest: true,
  };
}
