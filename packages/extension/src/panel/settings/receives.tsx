/** What the tracker in use receives: every field of its tool, to change, add or take out. */
import type { FieldMapping, Overview, SettingChange } from "@exploroo/protocol";
import { useSignal } from "@preact/signals";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Field } from "../parts/field.js";
import { withoutHidden } from "../safe.js";
import { WORDS } from "../words.js";
import { mappingFrom, renamedBy, shownText } from "./mapping.js";

const { settings } = WORDS;
const { receives: say } = settings;

type Destination = Overview["destination"];

/** The tracker's own words for each of ours, so a bug can become a defect there. */
function Renames({ name, mapping }: { name: string; mapping: FieldMapping }) {
  const ours = renamedBy(mapping);
  if (ours.length === 0) return null;
  return (
    <details>
      <summary>{say.words(ours.map((word) => mapping.translate?.[word] ?? word))}</summary>
      <div class="renames">
        {ours.map((word) => (
          <Field key={word} label={say.becomes(word)}>
            <input
              name={`as ${name} ${word}`}
              defaultValue={mapping.translate?.[word] ?? word}
              maxLength={200}
            />
          </Field>
        ))}
      </div>
    </details>
  );
}

function Row({ name, mapping }: { name: string; mapping: FieldMapping }) {
  const text = shownText(mapping);
  const isLong = text.includes("\n") || text.length > 40;
  const says = "says" in mapping ? Object.values(mapping.says ?? {}) : [];
  return (
    <div>
      <Field label={withoutHidden(name)}>
        {isLong ? (
          <textarea name={`to ${name}`} rows={3} maxLength={8000} defaultValue={text} />
        ) : (
          <input name={`to ${name}`} maxLength={8000} defaultValue={text} />
        )}
      </Field>
      {says.length > 0 && <p class="note">{withoutHidden(says.join(". "))}</p>}
      <Renames name={name} mapping={mapping} />
    </div>
  );
}

function NewField() {
  return (
    <fieldset class="pair">
      <legend>{say.add}</legend>
      <Field label={say.name}>
        <input name="new-name" maxLength={100} />
      </Field>
      <Field label={say.gets}>
        <input name="new-text" maxLength={8000} />
      </Field>
    </fieldset>
  );
}

function changesIn(form: HTMLFormElement, { id, tracker }: Destination): SettingChange[] {
  const data = new FormData(form);
  const read = (name: string) => String(data.get(name) ?? "").trim();
  const put = (name: string, mapping: FieldMapping | null): SettingChange => ({
    path: ["destinations", id, "fields", name],
    value: mapping as SettingChange["value"],
  });
  const changed = Object.entries(tracker?.fields ?? {}).flatMap(([name, before]) => {
    const text = read(`to ${name}`);
    // An emptied field is not sent any more.
    if (!text) return [put(name, null)];
    const next = mappingFrom(text, before, (ours) => read(`as ${name} ${ours}`));
    return JSON.stringify(next) === JSON.stringify(before) ? [] : [put(name, next)];
  });
  const [name, text] = [read("new-name"), read("new-text")];
  return name && text ? [...changed, put(name, mappingFrom(text))] : changed;
}

export function Receives({ destination }: { destination: Destination }) {
  const store = useStore();
  const isSaved = useSignal(false);
  const { label, tracker } = destination;
  if (!tracker) return null;
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    change(store, changesIn(form, destination));
    isSaved.value = true;
  };
  return (
    <details class="adding">
      <summary>{say.title(label)}</summary>
      {/* Drawn anew when the settings change, so it never shows an old value. */}
      <form
        class="flow"
        key={JSON.stringify(tracker.fields)}
        onSubmit={save}
        onInput={() => (isSaved.value = false)}
      >
        <p class="note">{say.how}</p>
        {Object.entries(tracker.fields).map(([name, mapping]) => (
          <Row key={name} name={name} mapping={mapping} />
        ))}
        <NewField />
        <button type="submit" class="side">
          {settings.save}
        </button>
        <p class="note" role="status">
          {isSaved.value ? say.saved : say.after}
        </p>
      </form>
    </details>
  );
}
