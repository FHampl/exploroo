/** What the hub has told the panel, and how each message changes it. Pure, so every step can be tested. */
import type {
  AskMessage,
  Draft,
  FromHub,
  ReplyMessage,
  StateMessage,
  TrackersMessage,
} from "@exploroo/protocol";

export interface Model {
  state: StateMessage | undefined;
  replies: readonly ReplyMessage[];
  drafts: readonly Draft[];
  asks: readonly AskMessage[];
  /** What came of looking for connectors that the AI already has. */
  trackers?: TrackersMessage;
}

export const EMPTY: Model = { state: undefined, replies: [], drafts: [], asks: [] };

/** As many as the hub keeps. */
const MOST_REPLIES = 300;

/** A later message with the same id takes the place of the earlier one. */
function put<T extends { id: string }>(list: readonly T[], item: T): T[] {
  const at = list.findIndex((existing) => existing.id === item.id);
  return at < 0 ? [...list, item] : list.with(at, item);
}

export const needsYou = (draft: Draft) => draft.status !== "logged" && draft.status !== "dismissed";

function receiveState(model: Model, state: StateMessage): Model {
  const hasStopped = state.state === "off" && model.state !== undefined && model.state.state !== "off";
  if (!hasStopped) return { ...model, state };
  return { ...model, state, replies: [], asks: [], drafts: model.drafts.filter(needsYou) };
}

export function receive(model: Model, message: FromHub): Model {
  switch (message.type) {
    case "state":
      return receiveState(model, message);
    case "reply":
      return message.gone
        ? { ...model, replies: model.replies.filter(({ id }) => id !== message.id) }
        : { ...model, replies: put(model.replies, message).slice(-MOST_REPLIES) };
    case "draft":
      return message.draft.status === "dismissed"
        ? { ...model, drafts: model.drafts.filter(({ id }) => id !== message.draft.id) }
        : { ...model, drafts: put(model.drafts, message.draft) };
    case "ask":
      return message.open
        ? { ...model, asks: put(model.asks, message) }
        : { ...model, asks: model.asks.filter(({ id }) => id !== message.id) };
    case "trackers":
      return { ...model, trackers: message };
    case "picture":
    case "need":
    case "say":
    case "sound":
    case "hush":
    case "cut":
    case "order":
      return model;
  }
}
