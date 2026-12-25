/** Tells an order to the panel from a remark: only words that are nothing but the order count (TLK-8.b). */
import type { OrderMessage } from "@exploroo/protocol";

export type Order = OrderMessage["order"];

/** What people put around an order. It never turns another sentence into one. */
const LEAD =
  /^(?:ok(?:ay)?|yes|yeah|yep|great|good|perfect|cool|nice|all ?right|fine|sure|please|hey|exploroo|now|and|so|then|just|(?:can|could) you|let's|go ahead and|(?:that |this |it )?looks (?:good|great|fine|right)|that's (?:good|great|fine|right)|i(?:'d like to| would like to| want to)?) /;
const TAIL = / (?:please|now|then|thanks|thank you|for me|exploroo)$/;

const ONE = "(?:it|this|that|(?:this|that|the) (?:one|draft|issue|bug|improvement|question))";
const MANY =
  "(?:them|them all|them both|everything|both|all|(?:both|all)(?: of)? (?:them|(?:the |these |those )?(?:drafts|issues|bugs)))";

/** Narrow on purpose. "Send it" and "delete this" are also said about the app under test. */
const ORDERS: readonly [Order, RegExp][] = [
  ["approve", new RegExp(`^(?:approved?|(?:approved?|log) ${ONE})$`)],
  ["approve-all", new RegExp(`^(?:approved?|log) ${MANY}$`)],
  ["dismiss", new RegExp(`^(?:dismiss|(?:dismiss|discard|reject) ${ONE}|throw ${ONE} away)$`)],
  ["next", /^(?:(?:show|open|go to)(?: me)? )?(?:the )?next (?:one|draft|issue)$/],
  ["previous", /^(?:(?:show|open|go to|go back to)(?: me)? )?(?:the )?previous (?:one|draft|issue)$/],
];

/**
 * What the speech engine was measured to write for an order, most often with an accent. Only spellings that mean nothing
 * else. "Approval" for "approve all" and "look it" for "log it" are left alone: they could be meant.
 */
const MISHEARD: readonly [RegExp, string][] = [
  [/\bapp?r(?:o|ou|oo)ve(?:s|ment)?\b/g, "approve"],
  [/\bapp?r(?:o|ou|oo)veit\b/g, "approve it"],
  [/\bapp?r(?:o|ou|oo)ved\b/g, "approved"],
  [/^approve is$/, "approve it"],
  [/^(next|previous) on(?: it)?$/, "$1 one"],
];

function bare(text: string): string {
  let rest = text
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .trim();
  for (const [heard, meant] of MISHEARD) rest = rest.replace(heard, meant);
  for (let before = ""; before !== rest; ) {
    before = rest;
    rest = rest.replace(LEAD, "").replace(TAIL, "");
  }
  return rest;
}

export function orderIn(text: string): Order | undefined {
  const words = bare(text);
  return ORDERS.find(([, pattern]) => pattern.test(words))?.[0];
}
