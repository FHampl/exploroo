/** Puts together the card of a remark from what the engine holds at the moment the AI is asked. */
import type { Abilities, Draft, Settings } from "@exploroo/protocol";
import { buildCard, type Departed } from "../context/card.js";
import { cardRemark, joinedRemark, type Thread } from "./threads.js";

export interface CardFacts {
  /** Has this AI read the remark's earlier words? */
  isKnown: boolean;
  abilities: Abilities;
  settings: Settings;
  drafts: readonly Draft[];
  /** Drafts that were dismissed or logged since this AI's last card. */
  left?: readonly Departed[];
}

const canBeCorrected = (draft: Draft) => draft.status === "waiting" || draft.status === "failed";

export function cardFor(thread: Thread, facts: CardFacts): string {
  const { isKnown, abilities, settings, drafts, left = [] } = facts;
  const waiting = drafts.filter(canBeCorrected);
  const corrected = waiting.find(({ id }) => id === thread.corrects);
  const card = buildCard({
    remark: isKnown ? cardRemark(thread) : joinedRemark(thread),
    path: thread.path,
    trouble: thread.trouble,
    troubleTotal: thread.troubleTotal,
    abilities,
    waiting: waiting.map(({ id, text }) => ({ id, title: text.title })),
    mask: settings.privacy.mask,
    notes: thread.notes ?? [],
    left,
    ...(corrected ? { draft: { id: corrected.id, text: corrected.text } } : {}),
    ...(thread.question === undefined ? {} : { question: thread.question }),
  });
  return card.text;
}
