/** What a tracker wants before it takes the issue: pick or type it once, and it stays for every issue. */
import type { Draft, Want } from "@exploroo/protocol";
import { useSignal } from "@preact/signals";
import { fill } from "../actions.js";
import { CodeBox } from "../parts/code-box.js";
import { useStore } from "../parts/context.js";
import { Field } from "../parts/field.js";
import { withoutHidden } from "../safe.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";

const { wanted: say } = WORDS;

/** What the person can still give. */
export const openWants = ({ status, refusal }: Draft): Want[] =>
  status === "failed"
    ? (refusal?.wants ?? []).filter(({ canFill, now }) => canFill && now === undefined)
    : [];

/** The tracker's refusal is over once everything it wanted has a value. */
export function filledWants({ status, refusal }: Draft): Want[] {
  const wants = refusal?.wants ?? [];
  const isDone = status === "failed" && wants.length > 0 && wants.every(({ now }) => now !== undefined);
  return isDone ? wants : [];
}

/** Data is laid out to be read. Anything else stays as it came. */
function readable(answer: string): string {
  try {
    return withoutHidden(JSON.stringify(JSON.parse(answer), null, 2));
  } catch {
    return withoutHidden(answer);
  }
}

export function FullAnswer({ draft }: { draft: Draft }) {
  const isCopied = useSignal(false);
  if (draft.status !== "failed" || !draft.refusal) return null;
  const text = readable(draft.refusal.answer);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    isCopied.value = true;
  };
  return (
    <details>
      <summary>{say.answered(draft.destination.label)}</summary>
      <div class="flow-tight">
        <CodeBox label={say.answered(draft.destination.label)} text={text} />
        <button type="button" class="link" onClick={copy}>
          <span aria-live="polite">{isCopied.value ? WORDS.copied : WORDS.copy}</span>
        </button>
      </div>
    </details>
  );
}

function Choice({ want }: { want: Want }) {
  if (want.options.length === 0) return <input name={want.field} maxLength={2000} />;
  return (
    <select name={want.field}>
      <option value="">{say.choose}</option>
      {want.options.map(({ label }, place) => (
        <option key={place} value={place}>
          {withoutHidden(label)}
        </option>
      ))}
    </select>
  );
}

type Values = Parameters<typeof fill>[2];

function readForm(form: HTMLFormElement, wants: readonly Want[]): Values {
  const data = new FormData(form);
  return wants.flatMap(({ field, options }): Values => {
    const text = String(data.get(field) ?? "").trim();
    if (!text) return [];
    return options.length > 0 ? [{ field, option: Number(text) }] : [{ field, text }];
  });
}

export function Wanted({ draft }: { draft: Draft }) {
  const store = useStore();
  const problem = useSignal("");
  const wants = openWants(draft);
  if (wants.length === 0) return null;
  const isBusy = store.busy.value.has(draft.id);
  const place = draft.destination.label;
  const keep = (event: SubmitEvent) => {
    event.preventDefault();
    const values = readForm(event.currentTarget as HTMLFormElement, wants);
    problem.value = values.length > 0 ? "" : say.nothing;
    if (values.length > 0) fill(store, draft, values);
  };
  return (
    <form class="flow-tight" onSubmit={keep} aria-label={say.title(place)}>
      {wants.map((want) => (
        <Field key={want.field} label={withoutHidden(want.name)}>
          <Choice want={want} />
        </Field>
      ))}
      {problem.value && <p role="alert">{problem.value}</p>}
      <button type="submit" class="main" disabled={isBusy || !canAct(store)}>
        {say.keep}
      </button>
      <p class="note" role="status">
        {isBusy ? say.finding(place) : say.stays(place)}
      </p>
    </form>
  );
}
