/** Answers the views ask of the model: which drafts wait, what belongs to one remark, what to say aloud to a screen reader. */
import type { Draft, FromHub, ReplyMessage } from "@exploroo/protocol";
import { type Model, needsYou } from "./model.js";
import { WORDS } from "./words.js";

/** One remark with everything said about it, in the order it first appeared. */
export interface Exchange {
  id: string;
  you: ReplyMessage[];
  exploroo: ReplyMessage[];
}

export const openDrafts = (model: Model) => model.drafts.filter(needsYou);
export const loggedDrafts = (model: Model) => model.drafts.filter(({ status }) => status === "logged");

/** An unknown outcome is left out: only a look at the tracker can say if sending again makes a second issue. */
export const canApprove = (draft: Draft) => draft.status === "waiting" || draft.status === "failed";

export function exchanges(replies: readonly ReplyMessage[]): Exchange[] {
  const found = new Map<string, Exchange>();
  for (const reply of replies) {
    const id = reply.remarkId ?? reply.id;
    const exchange = found.get(id) ?? { id, you: [], exploroo: [] };
    exchange[reply.from].push(reply);
    found.set(id, exchange);
  }
  return [...found.values()];
}

/** What the person is saying right now. It stands beside the microphone, so that nothing they look at moves (TLK-9.b). */
const isLive = (reply: ReplyMessage, remarkId: string | undefined) =>
  remarkId !== undefined && reply.id === `said-${remarkId}` && !reply.final;

export const liveWords = ({ replies }: Model, remarkId: string | undefined) =>
  replies.findLast((reply) => isLive(reply, remarkId))?.text ?? "";

export const withoutLive = ({ replies }: Model, remarkId: string | undefined) =>
  replies.filter((reply) => !isLive(reply, remarkId));

/** The reply that is being said aloud. */
export const spokenReply = ({ replies }: Model, saying: string | undefined) =>
  saying === undefined
    ? undefined
    : replies.findLast(({ from, text }) => from === "exploroo" && text.includes(saying));

function draftNews(before: Model, after: Model, draft: Draft): string {
  const earlier = before.drafts.find(({ id }) => id === draft.id);
  const { title } = draft.text;
  if (!earlier) return WORDS.news.draft(draft.text.kind, title, openDrafts(after).length);
  if (earlier.status !== draft.status) {
    if (draft.status === "logged") return WORDS.news.logged(title);
    if (draft.status === "failed") return WORDS.news.failed(title, draft.problem ?? "");
    if (draft.status === "unknown") return WORDS.news.unknown(title);
  }
  return earlier.fingerprint === draft.fingerprint ? "" : WORDS.news.changed(title);
}

/** The polite announcement a message deserves, or nothing. Words still arriving are never announced. */
export function newsOf(before: Model, after: Model, message: FromHub): string {
  switch (message.type) {
    case "state":
      return before.state?.state === message.state ? "" : WORDS.state[message.state];
    case "reply":
      return message.from === "exploroo" && message.final && !message.gone ? message.text : "";
    case "draft":
      return draftNews(before, after, message.draft);
    case "ask":
      return message.open ? WORDS.news.ask(message.kind, message.title) : "";
    case "trackers":
    case "picture":
    case "need":
    case "say":
    case "sound":
    case "hush":
    case "cut":
    case "order":
      return "";
  }
}
