/** Adding a tracker by hand: who holds its connector, the tool that creates an issue, and what goes into its fields. */
import { useSignal } from "@preact/signals";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Field } from "../views/draft-editor.js";
import { WORDS } from "../words.js";
import { type ConnectorDraft, connectorChange } from "./connector.js";

const { connector: say } = WORDS.settings;
const MAX_FIELDS = 12;

function readForm(form: HTMLFormElement): ConnectorDraft {
  const data = new FormData(form);
  const read = (name: string) => String(data.get(name) ?? "").trim();
  const texts = data.getAll("field-text").map((text) => String(text).trim());
  const names = data.getAll("field-name").map((name) => String(name).trim());
  return {
    name: read("name"),
    heldBy: read("held-by"),
    serverName: read("server-name"),
    address: read("address"),
    signIn: read("sign-in") || "none",
    tool: read("tool"),
    fields: names.map((name, place) => ({ name, text: texts[place] ?? "" })),
  };
}

function WhereItIs() {
  const isAgents = useSignal(true);
  return (
    <>
      <fieldset class="flow-tight">
        <legend>{say.where}</legend>
        <label class="check">
          <input
            type="radio"
            name="held-by"
            value="agent"
            checked={isAgents.value}
            onChange={() => (isAgents.value = true)}
          />
          {say.agent}
        </label>
        <label class="check">
          <input
            type="radio"
            name="held-by"
            value="exploroo"
            checked={!isAgents.value}
            onChange={() => (isAgents.value = false)}
          />
          {say.exploroo}
        </label>
      </fieldset>
      {isAgents.value ? (
        <Field label={say.serverName}>
          <input name="server-name" />
        </Field>
      ) : (
        <>
          <Field label={say.address}>
            <input name="address" />
          </Field>
          <Field label={say.signIn}>
            <select name="sign-in">
              {Object.entries(say.signIns).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
    </>
  );
}

function FieldRows() {
  const rows = useSignal(2);
  return (
    <fieldset class="flow-tight">
      <legend>{say.fields}</legend>
      <p class="note">{say.fieldHint}</p>
      {Array.from({ length: rows.value }, (_, place) => (
        <div key={place} class="pair">
          <input
            name="field-name"
            aria-label={say.field(place + 1)}
            placeholder={["title", "description"][place] ?? ""}
          />
          <input
            name="field-text"
            aria-label={say.text(place + 1)}
            placeholder={["{title}", "{body}"][place] ?? ""}
          />
        </div>
      ))}
      {rows.value < MAX_FIELDS && (
        <button type="button" class="link" onClick={() => rows.value++}>
          {say.more}
        </button>
      )}
    </fieldset>
  );
}

export function ConnectorForm() {
  const store = useStore();
  const problem = useSignal("");
  const add = (event: SubmitEvent) => {
    event.preventDefault();
    const made = connectorChange(readForm(event.currentTarget as HTMLFormElement));
    problem.value = made ? "" : say.missing;
    if (made) change(store, [made]);
  };
  return (
    <details>
      <summary>{say.open}</summary>
      <form class="flow" onSubmit={add}>
        <p>{say.easy}</p>
        <Field label={say.name}>
          <input name="name" maxLength={40} placeholder={say.nameHint} />
        </Field>
        <WhereItIs />
        <Field label={say.tool}>
          <input name="tool" />
        </Field>
        <FieldRows />
        {problem.value && <p role="alert">{problem.value}</p>}
        <button type="submit" class="side">
          {say.add}
        </button>
        <p class="note">{say.after}</p>
      </form>
    </details>
  );
}
