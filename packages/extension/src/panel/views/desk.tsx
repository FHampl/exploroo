/** The desk: the draft you are looking at, under your own words, and the others waiting beside it. */
import type { ReplyMessage } from "@exploroo/protocol";
import { useStore } from "../parts/context.js";
import { Said } from "../parts/said.js";
import { WORDS } from "../words.js";
import { DraftCard } from "./draft-card.js";
import { DraftEditor } from "./draft-editor.js";
import { Answer } from "./exchange.js";
import { WaitingList } from "./waiting-list.js";

export function Desk({ answers = [] }: { answers?: ReplyMessage[] }) {
  const store = useStore();
  const draft = store.selected.value;
  // Choosing works on the whole list, so the open draft goes back into it.
  if (!draft || store.chosen.value) return <WaitingList />;
  const isEditing = store.editingId.value === draft.id;
  return (
    <>
      {draft.words.map((words, place) => (
        <Said
          key={place}
          label={words.spoken ? WORDS.talk.youSaid : WORDS.talk.youWrote}
          text={words.text}
          kind={draft.text.kind}
        />
      ))}
      {answers.map((reply) => (
        <Answer key={reply.id} reply={reply} />
      ))}
      {isEditing ? <DraftEditor key={draft.id} draft={draft} /> : <DraftCard key={draft.id} draft={draft} />}
      <WaitingList />
    </>
  );
}
