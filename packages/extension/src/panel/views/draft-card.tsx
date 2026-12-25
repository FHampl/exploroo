/** One draft, ready to read and decide: what it says, what goes with it, and the buttons that settle it. */
import type { Draft } from "@exploroo/protocol";
import { useId } from "preact/hooks";
import { KindWord } from "../../design/kind.js";
import { approve, dismiss } from "../actions.js";
import { changedParts } from "../late-change.js";
import { useStore } from "../parts/context.js";
import { Fact, Facts } from "../parts/facts.js";
import { canAct, isHandsFree, type Store } from "../store.js";
import { WORDS } from "../words.js";
import { Attached, Evidence } from "./draft-evidence.js";
import { FirstPreview } from "./first-preview.js";
import { FullAnswer, filledWants, openWants, Wanted } from "./wanted.js";

const { draft: say } = WORDS;

export const kindWord = (store: Store, kind: Draft["text"]["kind"]) =>
  store.model.value.state?.overview.words[kind] ?? kind;

/** The steps the AI wrote, or the path itself when it wrote none. */
function pathOf({ text, path }: Draft): string {
  if (text.steps.length > 0) return text.steps.join(", ");
  return path
    .slice(-8)
    .map(({ target, place }) => target?.name || place.title)
    .join(", ");
}

/** Said on the card itself, because the text the person was reading is no longer there. */
function JustChanged({ draft }: { draft: Draft }) {
  const parts = changedParts(useStore(), draft);
  if (parts.length === 0) return null;
  return (
    <p class="outcome">
      <strong>{say.changed}</strong> {say.changedParts(parts)}
    </p>
  );
}

function Outcome({ draft }: { draft: Draft }) {
  const place = draft.destination.label;
  const filled = filledWants(draft).map(({ name, now = "" }) => WORDS.wanted.value(name, now));
  if (filled.length > 0) {
    return (
      <p class="outcome" role="status">
        <strong>{WORDS.wanted.filled(filled.join(", "))}</strong> {WORDS.wanted.next}
      </p>
    );
  }
  if (draft.status === "failed") {
    return (
      <div class="outcome" role="alert">
        <strong>{say.failed}</strong> {draft.problem}
      </div>
    );
  }
  if (draft.status === "unknown") {
    return (
      <div class="outcome" role="alert">
        <strong>{say.unknown(place)}</strong> {draft.problem} {say.unknownNext}
      </div>
    );
  }
  return null;
}

/** A key held down since before a change must not press the button once the hold is over. */
export const stopRepeat = (event: KeyboardEvent) => {
  if (event.repeat && event.key === "Enter") event.preventDefault();
};

function Buttons({ draft }: { draft: Draft }) {
  const store = useStore();
  const isBusy = store.busy.value.has(draft.id);
  if (draft.status === "sending") return <p class="note">{say.sending(draft.destination.label)}</p>;
  const isStuck = isBusy || !canAct(store);
  // What the tracker wants comes first. Sending the same again would only be refused again.
  const isSecond = draft.status === "unknown" || openWants(draft).length > 0;
  return (
    <>
      <div class="buttons">
        <button
          type="button"
          class={isSecond ? "side" : "main"}
          disabled={isStuck}
          aria-disabled={store.held.value.has(draft.id)}
          onKeyDown={stopRepeat}
          onClick={() => approve(store, [draft])}
        >
          {draft.status === "waiting" ? say.approve : say.again}
        </button>
        <button
          type="button"
          class="side"
          disabled={isStuck}
          onClick={() => (store.editingId.value = draft.id)}
        >
          {say.edit}
        </button>
        <button type="button" class="side" disabled={isStuck} onClick={() => dismiss(store, [draft.id])}>
          {say.dismiss}
        </button>
      </div>
      <p class="note">{isBusy ? say.saving : say.goesTo(draft.destination.label)}</p>
      {isHandsFree(store) && draft.status === "waiting" && <p class="note">{say.orSay}</p>}
    </>
  );
}

/** SEC-4.c: said on the card itself, where the approval would otherwise promise too much. */
function ApprovalLimit({ draft }: { draft: Draft }) {
  const destination = useStore().model.value.state?.overview.destination;
  if (destination?.id !== draft.destination.id || destination.approval !== "not-enforced") return null;
  return (
    <p class="outcome">
      {say.notEnforced(draft.destination.label)} {say.notEnforcedFix}
    </p>
  );
}

function DraftFacts({ draft }: { draft: Draft }) {
  const { text } = draft;
  const path = pathOf(draft);
  return (
    <Facts>
      <Fact term={say.happened}>{text.happened}</Fact>
      {text.expected && <Fact term={say.expected}>{text.expected}</Fact>}
      {path && <Fact term={say.path}>{path}</Fact>}
      {text.priority !== "normal" && <Fact term={say.priority}>{WORDS.priorities[text.priority]}</Fact>}
      {text.labels.length > 0 && <Fact term={say.labels}>{text.labels.join(", ")}</Fact>}
      <Fact term={say.evidence}>
        <Evidence draft={draft} />
      </Fact>
      {draft.staysBehind.length > 0 && <Fact term={say.stays}>{draft.staysBehind.join(" ")}</Fact>}
    </Facts>
  );
}

export function DraftCard({ draft }: { draft: Draft }) {
  const store = useStore();
  const titleId = useId();
  const all = store.drafts.value;
  const at = all.findIndex(({ id }) => id === draft.id) + 1;
  return (
    <article class="card card-new" aria-labelledby={titleId}>
      <div class="card-top">
        <KindWord kind={draft.text.kind} word={kindWord(store, draft.text.kind)} drawn />
        <span class="fact">{say.position(at, all.length)}</span>
      </div>
      <h2 class="card-title" id={titleId}>
        {draft.text.title}
      </h2>
      <JustChanged draft={draft} />
      {draft.isTest && draft.status === "waiting" && <p class="outcome">{say.test}</p>}
      <Outcome draft={draft} />
      <Wanted draft={draft} />
      <FullAnswer draft={draft} />
      <DraftFacts draft={draft} />
      <Attached draft={draft} />
      <FirstPreview draft={draft} />
      <ApprovalLimit draft={draft} />
      <Buttons draft={draft} />
    </article>
  );
}
