/** What became of the latest change of a logged issue, and the first one to a tracker before it goes. */
import type { Draft, IssueChange } from "@exploroo/protocol";
import { useStore } from "../parts/context.js";
import { dropChange, editSent, sendChange } from "../sent-actions.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";
import { CallView } from "./call-view.js";
import { stopRepeat } from "./draft-card.js";

const { change: say } = WORDS;

interface Changed {
  draft: Draft;
  change: IssueChange;
}

function Stays({ draft, change }: Changed) {
  if (change.stays.length === 0) return null;
  return <p class="outcome">{say.stays(draft.destination.label, change.stays)}</p>;
}

function Buttons({ draft, isFirst }: { draft: Draft; isFirst: boolean }) {
  const store = useStore();
  const isStuck = !canAct(store) || store.busy.value.has(draft.id);
  return (
    <div class="buttons">
      {isFirst && (
        <button
          type="button"
          class="main"
          disabled={isStuck}
          onKeyDown={stopRepeat}
          onClick={() => sendChange(store, draft)}
        >
          {say.send}
        </button>
      )}
      {draft.changing?.can !== "no" && (
        <button type="button" class="side" disabled={isStuck} onClick={() => editSent(store, draft)}>
          {say.editAgain}
        </button>
      )}
      <button type="button" class="side" disabled={isStuck} onClick={() => dropChange(store, draft)}>
        {say.letGo}
      </button>
    </div>
  );
}

function First({ draft, change }: Changed) {
  return (
    <div class="sent-change">
      <p class="outcome" role="status">
        {say.first(draft.destination.label)} {change.problem}
      </p>
      <CallView draft={draft} preview={change.preview ?? ""} label={say.preview} />
      <Stays draft={draft} change={change} />
      <Buttons draft={draft} isFirst />
    </div>
  );
}

function NotDone({ draft, change }: Changed) {
  const { label } = draft.destination;
  return (
    <div class="sent-change">
      <p class="outcome" role="alert">
        <strong>{change.status === "unknown" ? say.unknown(label) : say.failed(label)}</strong>{" "}
        {change.problem}
      </p>
      <Buttons draft={draft} isFirst={false} />
    </div>
  );
}

export function SentChange({ draft, change }: Changed) {
  const { label } = draft.destination;
  switch (change.status) {
    case "waiting":
      return <First draft={draft} change={change} />;
    case "sending":
      return (
        <p class="note sent-change" role="status">
          {say.sending(label)}
        </p>
      );
    case "done":
      return (
        <div class="sent-change" role="status">
          <p class="note">{say.done(label)}</p>
          <Stays draft={draft} change={change} />
        </div>
      );
    case "failed":
    case "unknown":
      return <NotDone draft={draft} change={change} />;
  }
}
