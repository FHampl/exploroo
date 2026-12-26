/** A logged issue, opened: the words behind it, what was sent, and its text to edit where the destination allows that. */
import type { Draft } from "@exploroo/protocol";
import { KindWord } from "../../design/kind.js";
import { useStore } from "../parts/context.js";
import { Said } from "../parts/said.js";
import { Wait } from "../parts/wait.js";
import { editSent, saveSent } from "../sent-actions.js";
import { canAct, type Store } from "../store.js";
import { WORDS } from "../words.js";
import { CallView } from "./call-view.js";
import { kindWord } from "./draft-card.js";
import { TextEditor } from "./draft-editor.js";
import { Attached, countsOf } from "./draft-evidence.js";
import { DraftFacts } from "./draft-facts.js";

const { change: say } = WORDS;

/** The card that asks if Exploroo may use what it found. */
const isAsked = (store: Store, { destination: { id } }: Draft) =>
  store.model.value.asks.some(
    (ask) =>
      ask.kind === "change" &&
      ask.changes.some(
        ({ path }) => JSON.stringify(path) === JSON.stringify(["destinations", id, "changes"]),
      ),
  );

function Edit({ draft }: { draft: Draft }) {
  const store = useStore();
  const { changing, destination, change } = draft;
  const isBusy = store.busy.value.has(draft.id);
  if (!changing || change?.status === "sending") return null;
  if (changing.can === "no") return <p class="note">{changing.why}</p>;
  if (changing.can === "ask" && isAsked(store, draft)) return <p class="outcome">{say.answerFirst}</p>;
  // A change that is not there yet has its own way back to the text.
  if (change && change.status !== "done") return null;
  const isLooking = changing.can === "ask" && isBusy;
  return (
    <>
      <div class="buttons">
        <button
          type="button"
          class="side"
          aria-label={say.edits(draft.text.title)}
          disabled={isBusy || !canAct(store)}
          onClick={() => editSent(store, draft)}
        >
          {say.edit}
        </button>
      </div>
      <Wait text={isLooking ? say.looking(destination.label) : undefined} />
      {changing.can === "ask" && !isLooking && <p class="note">{say.asksOnce(destination.label)}</p>}
    </>
  );
}

function Latest({ draft }: { draft: Draft }) {
  const { change, preview } = draft;
  if (change?.status !== "done" || !change.preview || change.preview === preview) return null;
  return (
    <details>
      <summary>{say.latest}</summary>
      <CallView draft={draft} preview={change.preview} label={say.latestPreview} />
    </details>
  );
}

export function isEditingSent(store: Store, { id, changing }: Draft): boolean {
  return store.changingId.value === id && changing?.can === "yes";
}

export function SentEditor({ draft }: { draft: Draft }) {
  const store = useStore();
  const { change, text, destination } = draft;
  return (
    <TextEditor
      from={change && change.status !== "done" ? change.text : text}
      label={say.form}
      saves={say.save(destination.label)}
      isBusy={store.busy.value.has(draft.id) || change?.status === "sending"}
      onSave={(now) => saveSent(store, draft, now)}
      onCancel={() => (store.changingId.value = undefined)}
    />
  );
}

export function SentIssue({ draft }: { draft: Draft }) {
  const store = useStore();
  const { kind } = draft.text;
  return (
    <div class="sent">
      {draft.words.map((words, place) => (
        <Said
          key={place}
          label={words.spoken ? WORDS.talk.youSaid : WORDS.talk.youWrote}
          text={words.text}
          kind={kind}
        />
      ))}
      <KindWord kind={kind} word={kindWord(store, kind)} />
      <DraftFacts draft={draft}>{countsOf(draft)}</DraftFacts>
      <Attached draft={draft} />
      <Latest draft={draft} />
      <Edit draft={draft} />
    </div>
  );
}
