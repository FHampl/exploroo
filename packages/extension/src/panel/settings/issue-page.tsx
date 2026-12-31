/** Where the tracker in use shows an issue, for one that answers with the address of a copy or with none. */
import type { Overview } from "@exploroo/protocol";
import { useSignal } from "@preact/signals";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Field } from "../parts/field.js";
import { WORDS } from "../words.js";

const { settings } = WORDS;
const { page: say } = settings;

/** The rule of the settings, so that a wrong address is told at its field and not far below it. */
export const ISSUE_PAGE =
  /^https?:\/\/[^\s{}/?#@\\]+\/[^\s{}]*(\{(id|key|number|iid|gid|identifier)\}[^\s{}]*)+$/;
const isAddress = (text: string) => ISSUE_PAGE.test(text) && URL.canParse(text);

export function IssuePage({ destination: { id, tracker } }: { destination: Overview["destination"] }) {
  const store = useStore();
  const wanted = useSignal<string | undefined>(undefined);
  if (!tracker) return null;
  const page = tracker.page ?? "";
  const isWrong = Boolean(wanted.value) && !isAddress(wanted.value ?? "");
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const value = String(data.get("page") ?? "").trim();
    wanted.value = value;
    if (value !== page && (!value || isAddress(value)))
      change(store, [{ path: ["destinations", id, "page"], value: value || null }]);
  };
  return (
    <details class="adding">
      <summary>{say.title}</summary>
      <form class="flow" onSubmit={save} onInput={() => (wanted.value = undefined)}>
        <p class="note">{say.how}</p>
        <Field label={say.address}>
          <input name="page" maxLength={500} placeholder={say.example} defaultValue={page} />
        </Field>
        {isWrong && (
          <p class="outcome" role="alert">
            {say.wrong}
          </p>
        )}
        <button type="submit" class="side">
          {settings.save}
        </button>
        {/* Said only when the settings hold it, because they can refuse it. */}
        <p class="note" role="status">
          {wanted.value === page ? say.saved : ""}
        </p>
      </form>
    </details>
  );
}
