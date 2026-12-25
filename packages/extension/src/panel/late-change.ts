/** A draft that changes under the person's eyes: what changed, and a short hold so a click meant for the old text is lost. */
import type { Draft, DraftText, FromHub } from "@exploroo/protocol";
import type { Signal } from "@preact/signals";
import { needsYou } from "./model.js";

/** Longer than a click or a key press that was already on its way. */
const HOLD_MS = 1000;
/** The hub shows a draft before it has stored the picture. Later than this, a picture is news. */
const ARRIVING_MS = 2000;

export interface LateChanges {
  /** Each changed draft as it was before its first change that the person may have missed. */
  changedFrom: Signal<ReadonlyMap<string, Draft>>;
  /** Drafts that changed within the last second. They cannot be approved. */
  held: Signal<ReadonlySet<string>>;
  /** What the person saved in the editor, so that its return is no surprise. */
  ownEdits: Map<string, string>;
  /** Drafts whose missing values the person just gave. The new exact text is their own doing. */
  ownFills: Set<string>;
  /** The latest hold on each draft, so that only its own can end it. */
  holds: Map<string, object>;
  /** When each draft was first told. */
  arrivals: Map<string, number>;
}

export type Part = keyof DraftText | "evidence" | "destination" | "exact";
const TEXT_PARTS = ["title", "kind", "happened", "expected", "steps", "priority", "labels"] as const;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const evidenceOf = ({ pictures, trouble, place, path, words }: Draft) => [
  pictures,
  trouble,
  place,
  path,
  words,
];

function besidesText(before: Draft, now: Draft): Part[] {
  const parts: Part[] = [];
  if (!same(evidenceOf(before), evidenceOf(now))) parts.push("evidence");
  if (!same(before.destination, now.destination)) parts.push("destination");
  return parts;
}

/** The draft is only now complete: it kept everything it had and got a picture. */
function isArriving(store: LateChanges, before: Draft, now: Draft): boolean {
  const age = Date.now() - (store.arrivals.get(now.id) ?? 0);
  const kept = now.pictures.slice(0, before.pictures.length);
  return (
    age < ARRIVING_MS &&
    now.pictures.length > before.pictures.length &&
    same(before.text, now.text) &&
    besidesText(before, { ...now, pictures: kept }).length === 0
  );
}

/** It came back unsent as it went, or has the values the person just gave. The card says both by itself. */
function isExpected(store: LateChanges, before: Draft, now: Draft): boolean {
  const isBack = before.status === "sending" && before.preview === now.preview;
  const isFilled = store.ownFills.has(now.id);
  if (now.refusal?.wants.some((want) => want.now !== undefined)) store.ownFills.delete(now.id);
  return (isBack || isFilled) && same(before.text, now.text) && besidesText(before, now).length === 0;
}

/** What is different from the text the person last had reason to know. */
export function changedParts(store: LateChanges, now: Draft): Part[] {
  const before = store.changedFrom.value.get(now.id);
  if (!before) return [];
  const inText = TEXT_PARTS.filter((part) => !same(before.text[part], now.text[part]));
  const parts = [...inText, ...besidesText(before, now)];
  return parts.length > 0 ? parts : ["exact"];
}

/** The person starts reading this draft now, or wrote it. */
export function forgetChange(store: LateChanges, id: string): void {
  if (!store.changedFrom.peek().has(id)) return;
  store.changedFrom.value = new Map([...store.changedFrom.peek()].filter(([known]) => known !== id));
}

function hold(store: LateChanges, id: string): void {
  const own = {};
  store.holds.set(id, own);
  store.held.value = new Set([...store.held.peek(), id]);
  setTimeout(() => {
    if (store.holds.get(id) !== own) return;
    store.holds.delete(id);
    store.held.value = new Set([...store.held.peek()].filter((held) => held !== id));
  }, HOLD_MS);
}

export function noteChange(store: LateChanges, known: readonly Draft[], message: FromHub): void {
  if (message.type !== "draft") return;
  const now = message.draft;
  const before = known.find(({ id }) => id === now.id);
  if (!needsYou(now)) {
    store.arrivals.delete(now.id);
    forgetChange(store, now.id);
    return;
  }
  if (!before) store.arrivals.set(now.id, Date.now());
  if (!before || before.fingerprint === now.fingerprint) return;
  if (isArriving(store, before, now) || isExpected(store, before, now)) {
    hold(store, now.id);
    return;
  }
  const isOwn =
    store.ownEdits.get(now.id) === JSON.stringify(now.text) && besidesText(before, now).length === 0;
  store.ownEdits.delete(now.id);
  if (isOwn) {
    forgetChange(store, now.id);
    return;
  }
  if (store.changedFrom.peek().get(now.id)?.fingerprint === now.fingerprint) forgetChange(store, now.id);
  else if (!store.changedFrom.peek().has(now.id))
    store.changedFrom.value = new Map([...store.changedFrom.peek(), [now.id, before]]);
  hold(store, now.id);
}
