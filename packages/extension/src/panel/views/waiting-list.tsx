/** The drafts waiting for you: open one, approve all, or choose several to approve, merge or dismiss. */
import type { Draft } from "@exploroo/protocol";
import { KindWord } from "../../design/kind.js";
import { Tally } from "../../design/signs.js";
import { approve, approveAll, choose, dismiss, merge, openDraft } from "../actions.js";
import { canApproveUnopened, isReady, needsLook } from "../first-look.js";
import { useStore } from "../parts/context.js";
import { canAct, type Store } from "../store.js";
import { WORDS } from "../words.js";
import { kindWord, stopRepeat } from "./draft-card.js";

const { waiting: say } = WORDS;

const isHeld = (store: Store, drafts: Draft[]) => drafts.some(({ id }) => store.held.value.has(id));

function stateNote(store: Store, draft: Draft): string {
  if (draft.status === "sending" || store.busy.value.has(draft.id)) return say.states.sending;
  if (needsLook(store, draft)) return say.states.look;
  if (store.changedFrom.value.has(draft.id)) return say.states.changed;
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
  const seen = drafts.filter((draft) => canApproveUnopened(store, draft));
  const isStuck = !canAct(store) || drafts.length === 0;
  return (
    <div class="buttons">
      <button
        type="button"
        class="main"
        disabled={isStuck || seen.length === 0}
        aria-disabled={isHeld(store, seen)}
        onKeyDown={stopRepeat}
        onClick={() => approve(store, seen)}
      >
        {say.approve(seen.length)}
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

/** Nothing to approve unseen? Then opening is the main thing to do. */
function ListButtons({ isDeskEmpty }: { isDeskEmpty: boolean }) {
  const store = useStore();
  const ready = store.drafts.value.filter((draft) => isReady(store, draft));
  const seen = ready.filter((draft) => canApproveUnopened(store, draft));
  const first = ready.find((draft) => needsLook(store, draft)) ?? ready[0];
  if (!first || (!isDeskEmpty && ready.length < 2)) return null;
  return (
    <div class="buttons">
      {seen.length > 0 && (
        <button
          type="button"
          class={isDeskEmpty ? "main" : "side"}
          disabled={!canAct(store)}
          aria-disabled={isHeld(store, seen)}
          onKeyDown={stopRepeat}
          onClick={() => approveAll(store)}
        >
          {say.all(seen.length, ready.length)}
        </button>
      )}
      {isDeskEmpty && (
        <button
          type="button"
          class={seen.length > 0 ? "side" : "main"}
          onClick={() => openDraft(store, first.id)}
        >
          {ready.length > 1 ? say.oneByOne : say.openIt}
        </button>
      )}
      {ready.length > 1 && (
        <button type="button" class="link" onClick={() => (store.chosen.value = new Set())}>
          {say.choose}
        </button>
      )}
    </div>
  );
}

function LeftOut() {
  const store = useStore();
  const amount = store.drafts.value.filter(
    (draft) => isReady(store, draft) && needsLook(store, draft),
  ).length;
  return amount > 0 ? <p class="note">{say.look(amount)}</p> : null;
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
      <LeftOut />
    </section>
  );
}
