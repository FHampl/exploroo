/** What each kind of issue is called, and the priority and labels it starts with. */
import type { Kind, Overview, Priority, SettingChange } from "@exploroo/protocol";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Field } from "../parts/field.js";
import { splitList } from "../views/draft-editor.js";
import { WORDS } from "../words.js";
import { Section } from "./section.js";

const { settings: say } = WORDS;
const KINDS = Object.keys(WORDS.kinds) as Kind[];
const PRIORITIES = Object.keys(WORDS.priorities) as Priority[];

export type IssueDefaults = Pick<Overview, "words" | "priority" | "labels">;

/** Only what is different from now. A word cannot be empty; labels can, and that removes them. */
export function issueChanges(read: (name: string) => string, now: IssueDefaults): SettingChange[] {
  return KINDS.flatMap((kind) => {
    const word = read(`${kind}-word`);
    const priority = read(`${kind}-priority`);
    const labels = splitList(read(`${kind}-labels`), ",").slice(0, 10);
    const changes: SettingChange[] = [];
    if (word && word !== now.words[kind]) changes.push({ path: ["issue", "words", kind], value: word });
    if (priority !== now.priority[kind]) {
      changes.push({ path: ["issue", "priority", kind], value: priority });
    }
    if (labels.join() !== now.labels[kind].join()) {
      changes.push({ path: ["issue", "labels", kind], value: labels });
    }
    return changes;
  });
}

function KindFields({ kind, now }: { kind: Kind; now: IssueDefaults }) {
  return (
    <fieldset class="kind-settings">
      <legend class={`kind kind-${kind}`}>{WORDS.kinds[kind]}</legend>
      <div class="pair">
        <Field label={say.issue.word}>
          <input
            name={`${kind}-word`}
            aria-label={say.issue.wordFor(kind)}
            maxLength={30}
            defaultValue={now.words[kind]}
          />
        </Field>
        <Field label={say.issue.priority}>
          <select name={`${kind}-priority`}>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority} selected={priority === now.priority[kind]}>
                {WORDS.priorities[priority]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={say.issue.labels}>
        <input name={`${kind}-labels`} defaultValue={now.labels[kind].join(", ")} />
      </Field>
    </fieldset>
  );
}

export function IssueWords({ now }: { now: IssueDefaults }) {
  const store = useStore();
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    change(
      store,
      issueChanges((name) => String(data.get(name) ?? "").trim(), now),
    );
  };
  return (
    <Section title={say.issue.title} now={KINDS.map((kind) => now.words[kind]).join(", ")}>
      <form class="flow" onSubmit={save}>
        {KINDS.map((kind) => (
          // A changed value draws the fields again, so they never show an old one.
          <KindFields
            key={JSON.stringify([kind, now.words[kind], now.priority[kind], now.labels[kind]])}
            kind={kind}
            now={now}
          />
        ))}
        <button type="submit" class="side" aria-label={`${say.save}: ${say.issue.title}`}>
          {say.save}
        </button>
      </form>
    </Section>
  );
}
