/** Editing a draft in its place on the card. Your original words above it never change. */
import type { Draft, DraftText, Kind, Priority } from "@exploroo/protocol";
import { useSignal } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { edit } from "../actions.js";
import { useStore } from "../parts/context.js";
import { withoutHidden } from "../safe.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";
import { kindWord } from "./draft-card.js";

const { draft: say } = WORDS;
const KINDS = Object.keys(WORDS.kinds) as Kind[];
const PRIORITIES = Object.keys(WORDS.priorities) as Priority[];

export const splitList = (text: string, at: string | RegExp) =>
  text
    .split(at)
    .map((part) => part.trim())
    .filter(Boolean);

/** The fields hold only what can be seen, so what is saved is what was read. */
const seenText = (text: DraftText): DraftText => ({
  ...text,
  title: withoutHidden(text.title),
  happened: withoutHidden(text.happened),
  expected: withoutHidden(text.expected),
  steps: text.steps.map(withoutHidden),
  labels: text.labels.map(withoutHidden),
});

function readForm(form: HTMLFormElement): DraftText {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "").trim();
  return {
    kind: text("kind") as Kind,
    title: text("title"),
    happened: text("happened"),
    expected: text("expected"),
    steps: splitList(text("steps"), /\r?\n/).slice(0, 30),
    priority: text("priority") as Priority,
    labels: splitList(text("labels"), ",").slice(0, 10),
  };
}

export function Field({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the field is the child
    <label class="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function KindChoice({ kind }: { kind: Kind }) {
  const store = useStore();
  return (
    <fieldset class="kinds">
      <legend class="unseen">{say.kind}</legend>
      {KINDS.map((each) => (
        <label key={each} class="kind-choice">
          <input type="radio" name="kind" value={each} defaultChecked={each === kind} />
          <span class={`kind kind-${each}`}>{kindWord(store, each)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Fields({ text }: { text: DraftText }) {
  const first = useRef<HTMLTextAreaElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <>
      <KindChoice kind={text.kind} />
      <Field label={say.title}>
        <textarea
          ref={first}
          name="title"
          rows={1}
          maxLength={200}
          defaultValue={text.title}
          class="card-title"
        />
      </Field>
      <Field label={say.happened}>
        <textarea name="happened" rows={2} maxLength={4000} defaultValue={text.happened} />
      </Field>
      <Field label={say.expected}>
        <textarea name="expected" rows={1} maxLength={4000} defaultValue={text.expected} />
      </Field>
      <Field label={say.steps}>
        <textarea name="steps" rows={2} maxLength={6000} defaultValue={text.steps.join("\n")} />
      </Field>
      <div class="pair">
        <Field label={say.priority}>
          <select name="priority" defaultValue={text.priority}>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority} selected={priority === text.priority}>
                {WORDS.priorities[priority]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={say.labelsHint}>
          <input name="labels" defaultValue={text.labels.join(", ")} />
        </Field>
      </div>
    </>
  );
}

export function DraftEditor({ draft }: { draft: Draft }) {
  const store = useStore();
  const problem = useSignal("");
  const opened = useRef(draft);
  const text = seenText(opened.current.text);
  const isLess = JSON.stringify(text) !== JSON.stringify(opened.current.text);
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const text = readForm(event.currentTarget as HTMLFormElement);
    if (text.title.length < 3 || !text.happened) problem.value = say.tooShort;
    else edit(store, draft, text);
  };
  return (
    <form class="card editor" onSubmit={save} aria-label={say.edit}>
      <Fields text={text} />
      {isLess && <p class="note">{say.leftOut}</p>}
      {problem.value && <p role="alert">{problem.value}</p>}
      {opened.current.fingerprint !== draft.fingerprint && <p role="status">{say.moved}</p>}
      <div class="buttons">
        <button type="submit" class="main" disabled={!canAct(store)}>
          {say.save}
        </button>
        <button type="button" class="side" onClick={() => (store.editingId.value = undefined)}>
          {say.cancel}
        </button>
      </div>
    </form>
  );
}
