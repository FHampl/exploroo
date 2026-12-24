/** What each kind of issue is called, and the priority and labels it starts with. */
import type { Kind, Overview, SettingChange } from "@exploroo/protocol";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Field, splitList } from "../views/draft-editor.js";
import { WORDS } from "../words.js";
import { Section } from "./section.js";

const { settings: say } = WORDS;
const KINDS = Object.keys(WORDS.kinds) as Kind[];

/** Only what was changed. An empty priority or label field means: leave it as it is. */
export function issueChanges(read: (name: string) => string, words: Overview["words"]): SettingChange[] {
  return KINDS.flatMap((kind) => {
    const word = read(`${kind}-word`);
    const priority = read(`${kind}-priority`);
    const labels = splitList(read(`${kind}-labels`), ",").slice(0, 10);
    const changes: SettingChange[] = [];
    if (word && word !== words[kind]) changes.push({ path: ["issue", "words", kind], value: word });
    if (priority) changes.push({ path: ["issue", "priority", kind], value: priority });
    if (labels.length > 0) changes.push({ path: ["issue", "labels", kind], value: labels });
    return changes;
  });
}

function KindFields({ kind, word }: { kind: Kind; word: string }) {
  return (
    <fieldset class="kind-settings">
      <legend class={`kind kind-${kind}`}>{WORDS.kinds[kind]}</legend>
      <Field label={say.issue.word(kind)}>
        <input name={`${kind}-word`} maxLength={30} defaultValue={word} />
      </Field>
      <div class="pair">
        <Field label={say.issue.priority}>
          <select name={`${kind}-priority`}>
            <option value="">{say.issue.keep}</option>
            {Object.entries(WORDS.priorities).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={say.issue.labels}>
          <input name={`${kind}-labels`} />
        </Field>
      </div>
    </fieldset>
  );
}

export function IssueWords({ words }: { words: Overview["words"] }) {
  const store = useStore();
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    change(
      store,
      issueChanges((name) => String(data.get(name) ?? "").trim(), words),
    );
  };
  return (
    <Section title={say.issue.title}>
      <form class="flow" onSubmit={save}>
        {KINDS.map((kind) => (
          <KindFields key={`${kind} ${words[kind]}`} kind={kind} word={words[kind]} />
        ))}
        <p class="note">{say.issue.hint}</p>
        <button type="submit" class="side" aria-label={`${say.save}: ${say.issue.title}`}>
          {say.save}
        </button>
      </form>
    </Section>
  );
}
