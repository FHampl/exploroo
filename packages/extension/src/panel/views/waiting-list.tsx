/** The drafts waiting for you: open one, approve all, or choose several to approve, merge or dismiss. */
import type { Draft } from "@exploroo/protocol";
import { KindWord } from "../../design/kind.js";
import { Tally } from "../../design/signs.js";
import { approve, approveAll, choose, dismiss, merge, openDraft } from "../actions.js";
import { useStore } from "../parts/context.js";
import { canAct, type Store } from "../store.js";
import { WORDS } from "../words.js";
import { isReady, kindWord } from "./draft-card.js";

const { waiting: say } = WORDS;

function stateNote(store: Store, draft: Draft): string {
  if (draft.status === "sending" || store.busy.value.has(draft.id)) return say.states.sending;
  return draft.status === "failed" || draft.status === "unknown" ? say.states[draft.status] : "";
}

function RowText({ draft }: { draft: Draft }) {
  const store = useStore();
  const note = stateNote(store, draft);
  return (
    <>
      <KindWord kind={draft.text.kind} word={kindWord(store, draft.text.kind)} />
      <span class="row-title">
        {draft.text.title}
        {note && <span class="note"> {note}</span>}
      </span>
    </>
  );
}

function Row({ draft }: { draft: Draft }) {
  const store = useStore();
  const chosen = store.chosen.value;
  if (!chosen) {
    return (
      <button type="button" class="row" onClick={() => openDraft(store, draft.id)}>
        <RowText draft={draft} />
      </button>
    );
  }
  return (
    <label class="row">
      <input
        type="checkbox"
        checked={chosen.has(draft.id)}
        disabled={!isReady(store, draft)}
        onChange={(event) => choose(store, draft.id, event.currentTarget.checked)}
      />
      <RowText draft={draft} />
    </label>
  );
}

function ChosenButtons({ chosen }: { chosen: ReadonlySet<string> }) {
  const store = useStore();
  const drafts = store.drafts.value.filter((draft) => chosen.has(draft.id) && isReady(store, draft));
  const ids = drafts.map(({ id }) => id);
  const isStuck = !canAct(store) || drafts.length === 0;
  return (
    <div class="buttons">
      <button type="button" class="main" disabled={isStuck} onClick={() => approve(store, drafts)}>
        {say.approve(drafts.length)}
      </button>
      <button
        type="button"
        class="side"
        disabled={isStuck || ids.length < 2 || ids.length > 10}
        onClick={() => merge(store, ids)}
      >
        {say.merge}
      </button>
      <button type="button" class="side" disabled={isStuck} onClick={() => dismiss(store, ids)}>
        {say.dismiss(drafts.length)}
      </button>
      <button type="button" class="link" onClick={() => (store.chosen.value = undefined)}>
        {say.done}
      </button>
    </div>
  );
}

function ListButtons({ isDeskEmpty }: { isDeskEmpty: boolean }) {
  const store = useStore();
  const ready = store.drafts.value.filter((draft) => isReady(store, draft));
  const [first] = ready;
  const choosing = ready.length > 1 && (
    <button type="button" class="link" onClick={() => (store.chosen.value = new Set())}>
      {say.choose}
    </button>
  );
  if (!first) return null;
  if (!isDeskEmpty && ready.length < 2) return null;
  return (
    <div class="buttons">
      <button
        type="button"
        class={isDeskEmpty ? "main" : "side"}
        disabled={!canAct(store)}
        onClick={() => approveAll(store)}
      >
        {say.all(ready.length)}
      </button>
      {isDeskEmpty && (
        <button type="button" class="side" onClick={() => openDraft(store, first.id)}>
          {ready.length > 1 ? say.oneByOne : say.openIt}
        </button>
      )}
      {choosing}
    </div>
  );
}

export function WaitingList() {
  const store = useStore();
  const all = store.drafts.value;
  const chosen = store.chosen.value;
  const selected = store.selected.value;
  const listed = chosen ? all : all.filter((draft) => draft !== selected);
  if (listed.length === 0) return null;
  return (
    <section class="waiting">
      <h2 class="label label-row">
        {say.title}
        <span class="unseen">, {say.drafts(all.length)}</span>
        <span class="ink">
          <Tally count={all.length} />
        </span>
      </h2>
      <ul class="rows">
        {listed.map((draft) => (
          <li key={draft.id}>
            <Row draft={draft} />
          </li>
        ))}
      </ul>
      {chosen ? <ChosenButtons chosen={chosen} /> : <ListButtons isDeskEmpty={!selected} />}
    </section>
  );
}
