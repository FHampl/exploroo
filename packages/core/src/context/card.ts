/** Builds the context card: what one remark tells the AI, in at most 800 estimated tokens. */
import type { Abilities, Draft, Step, Trouble } from "@exploroo/protocol";
import { asWords, type Facts, factsWith } from "./as-data.js";
import {
  ago,
  bareAddress,
  describeMark,
  describeStep,
  describeTrouble,
  type MarkLimits,
} from "./describe.js";
import type { Remark } from "./remark-recorder.js";
import { clip, clipMiddle, estimateTokens } from "./text.js";

export const CARD_TOKENS = 800;
const LONGEST_ID = 40;

export interface CardInput {
  remark: Remark;
  /** The newest steps, oldest first. The card shows eight. */
  path: Step[];
  /** What went wrong since the last remark, in any order. */
  trouble: Trouble[];
  /** How many there were, when `trouble` holds only some of them. */
  troubleTotal: number;
  abilities: Abilities;
  /** The waiting draft this remark corrects. */
  draft?: Pick<Draft, "id" | "text">;
  /** The question this remark answers. */
  question?: string;
  waiting: { id: string; title: string }[];
  /** The person's own strings to hide. */
  mask?: string[];
  /** Drafts of this AI that left the desk since its last card. It is told once, so it does not try to change them. */
  left?: readonly Departed[];
  /** What installed plug-ins added. It came from a program, so it is shown as data like the page. */
  notes?: readonly { label: string; text: string }[];
}

export interface Departed {
  id: string;
  title: string;
  how: "dismissed" | "logged";
}

/** Everything in estimated tokens, except `steps`, `troubles`, `waiting` and `left`, which count entries. */
interface Limits extends MarkLimits {
  words: number;
  where: number;
  steps: number;
  step: number;
  troubles: number;
  message: number;
  waiting: number;
  left: number;
  draft: number;
  /** For each thing a plug-in added. At 0 they are left out. */
  note: number;
}

const FULL: Limits = {
  words: 400,
  where: 40,
  name: 30,
  selector: 40,
  state: 15,
  around: 20,
  position: true,
  steps: 8,
  step: 12,
  troubles: 5,
  message: 40,
  waiting: 8,
  left: 6,
  draft: 200,
  note: 120,
};

/**
 * What goes first when the card is too long, one line at a time: what the AI can ask for again (surroundings, other
 * drafts, old steps, error texts), then the length of names, and the person's own words last.
 */
const CUTS: Partial<Limits>[] = [
  { around: 8, waiting: 4, note: 80 },
  { message: 20, step: 8 },
  { around: 0, waiting: 2, troubles: 3, note: 50 },
  { name: 15, selector: 20, state: 6, where: 25 },
  { troubles: 1, step: 5, draft: 120, note: 25, left: 3 },
  { steps: 4, waiting: 0, words: 300 },
  { name: 8, selector: 12, draft: 60, where: 15, note: 10 },
  { words: 200, message: 8, state: 3, note: 0, left: 0 },
  { steps: 2, name: 5, selector: 7, draft: 25, where: 10 },
  { words: 100, name: 4, selector: 5, position: false, state: 0, steps: 1 },
  // Only twenty marks with hostile names get this far.
  { selector: 0, draft: 8, where: 6 },
];

function whereRow({ remark }: CardInput, facts: Facts, limits: Limits): string {
  const { place, view } = remark;
  const parts = [
    facts.data("App", place.origin, limits.where),
    facts.data("page", place.title, limits.where),
    facts.data("address", bareAddress(place.address), limits.where),
    `window ${Math.round(view.width)}x${Math.round(view.height)}`,
  ];
  return parts.join(", ");
}

function pathRow({ path }: CardInput, facts: Facts, limits: Limits): string {
  const steps = path.slice(-limits.steps).map((step) => describeStep(step, facts, limits.step));
  return steps.length > 0 ? `Path, newest last: ${steps.join("; ")}` : "";
}

/** A surface that cannot see errors says nothing. "None" would be a claim it cannot make. */
function troubleRow(input: CardInput, facts: Facts, limits: Limits): string {
  if (!input.abilities.console && !input.abilities.network) return "";
  const total = Math.max(input.troubleTotal, input.trouble.length);
  if (total === 0) return "Trouble since the last remark: none";
  const shown = [...input.trouble].sort((a, b) => b.at - a.at).slice(0, limits.troubles);
  const rows = shown.map(
    (one) => `${describeTrouble(one, facts, limits.message)}, ${ago(one.at, input.remark.startedAt)}`,
  );
  const more = total > shown.length ? `; ${total - shown.length} more in get_errors` : "";
  return `Trouble since the last remark, ${total}: ${rows.join("; ")}${more}`;
}

/** An open draft is no proof. Two remarks in a row are usually two things, and the second must not eat the first. */
const ONLY_IF_CLEAR =
  "Replace that draft only if the words clearly correct it. If they are about something else, submit a new draft without replaces.";

function draftRow({ draft }: CardInput, facts: Facts, limits: Limits): string {
  if (!draft) return "";
  const { text } = draft;
  const half = Math.ceil(limits.draft / 2);
  const parts = [
    `May be about waiting draft ${asWords(clip(draft.id, LONGEST_ID))}, which was open when the person spoke: ${text.kind}, priority ${text.priority}`,
    facts.data("title", text.title, half),
    facts.data("happened", text.happened, limits.draft),
    text.expected ? facts.data("expected", text.expected, half) : "",
    text.steps.length > 0 ? facts.data("steps", text.steps.join("; "), half) : "",
    text.labels.length > 0 ? facts.data("labels", text.labels.join(", "), Math.min(half, 20)) : "",
  ];
  return `${parts.filter(Boolean).join(", ")}. ${ONLY_IF_CLEAR}`;
}

function waitingRow({ waiting, draft }: CardInput, facts: Facts, limits: Limits): string {
  const others = waiting.filter((one) => one.id !== draft?.id);
  if (others.length === 0 || limits.waiting === 0) return "";
  const shown = others
    .slice(-limits.waiting)
    .map((one) => facts.data(asWords(clip(one.id, LONGEST_ID)), one.title, 15));
  const more = others.length > shown.length ? `; ${others.length - shown.length} older` : "";
  return `Other drafts waiting: ${shown.join("; ")}${more}`;
}

/** A dismissed draft does not answer what the person says later. Without this an AI skips what it "did already". */
const STILL_DRAFT = "Draft what this remark says in full, also where it names the same thing again.";

function leftRow({ left = [] }: CardInput, facts: Facts, limits: Limits): string {
  if (left.length === 0 || limits.left === 0) return "";
  const shown = left
    .slice(-limits.left)
    .map(({ id, title, how }) => `${facts.data(asWords(clip(id, LONGEST_ID)), title, 15)} ${how}`);
  const more = left.length > shown.length ? `; ${left.length - shown.length} more` : "";
  const list = `${shown.join("; ")}${more}`;
  return `Left the desk since your last card and cannot be changed: ${list}. ${STILL_DRAFT}`;
}

const MOST_NOTES = 3;

function noteRows({ notes = [] }: CardInput, facts: Facts, limits: Limits): string[] {
  if (limits.note === 0) return [];
  return notes
    .slice(0, MOST_NOTES)
    .map(({ label, text }) => facts.data(`A plug-in, ${clip(label, 8)}, adds`, text, limits.note));
}

/** The AI must know that not all of it was meant for it (TLK-7.e). */
const LISTENING =
  "Heard with the microphone left open. A wish or a complaint in it is something to log, however casually it is said, also beside a question to you. If it holds none, such as thinking aloud or talk to someone else, draft nothing and answer like a colleague, in a few words.";

function render(input: CardInput, facts: Facts, limits: Limits): string {
  const { remark, question } = input;
  const said = clipMiddle(asWords(facts.plain(remark.words.text)), limits.words);
  const rows = [
    `Remark ${asWords(clip(remark.id, LONGEST_ID))}, ${remark.words.spoken ? "spoken" : "typed"}`,
    remark.handsFree ? LISTENING : "",
    question ? facts.data("Answers your question", question, limits.draft) : "",
    draftRow(input, facts, limits),
    `The person: ${said || "(no words, only marks)"}`,
    ...remark.words.marks.map((mark) => describeMark(mark, facts, limits)),
    whereRow(input, facts, limits),
    pathRow(input, facts, limits),
    troubleRow(input, facts, limits),
    ...noteRows(input, facts, limits),
    waitingRow(input, facts, limits),
    leftRow(input, facts, limits),
  ];
  return rows.filter(Boolean).join("\n");
}

export function buildCard(input: CardInput): { text: string; tokens: number } {
  const facts = factsWith(input.mask ?? []);
  let limits = FULL;
  let text = render(input, facts, limits);
  for (const cut of CUTS) {
    if (estimateTokens(text) <= CARD_TOKENS) break;
    limits = { ...limits, ...cut };
    text = render(input, facts, limits);
  }
  return { text, tokens: estimateTokens(text) };
}
