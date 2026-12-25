/** Folds earlier remarks into a few lines, so the tenth remark costs about as much as the second. */
import { asData } from "@exploroo/core";

const KEPT = 8;
const LONGEST = 240;

export interface PastRemark {
  /** The card of that remark. Only the person's words are kept from it. */
  card: string;
  said: string;
  drafts: string[];
  asked: string[];
}

const short = (text: string) => (text.length > LONGEST ? `${text.slice(0, LONGEST - 1)}…` : text);

function line({ card, said, drafts, asked }: PastRemark): string {
  // The card puts the person's words on one line, cleaned of anything that looks like a data mark.
  const words = /^The person: (.*)$/m.exec(card)?.[1] ?? "";
  const parts = [
    `The person: ${short(words)}`,
    said.trim() ? asData("you said", short(said.trim())) : "",
    ...asked.map((question) => asData("you asked", short(question))),
    ...drafts.map((title) => asData("you drafted", short(title))),
  ];
  return `- ${parts.filter(Boolean).join("; ")}`;
}

export class History {
  readonly #past: PastRemark[] = [];

  add(remark: PastRemark): void {
    this.#past.push(remark);
    if (this.#past.length > KEPT) this.#past.shift();
  }

  /** The message for the next remark. */
  before(card: string): string {
    if (this.#past.length === 0) return card;
    const about =
      "Earlier in this session, oldest first, for context only. A new remark on the same thing still gets its own draft:";
    return `${about}\n${this.#past.map(line).join("\n")}\n\nThe card for now:\n${card}`;
  }
}
