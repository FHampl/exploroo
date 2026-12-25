/** What was read from a picked connector and learned about the person's habits, to look at and say yes to once. */
import type { Overview, TrackerAsk, TrackerProposal } from "@exploroo/protocol";
import { type Signal, useSignal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Fact, Facts } from "../parts/facts.js";
import { Field } from "../parts/field.js";
import { Wait } from "../parts/wait.js";
import { withoutHidden } from "../safe.js";
import { WORDS } from "../words.js";
import { describeMapping, pickedChange, shownName } from "./picked.js";
import { TestIssue } from "./test-issue.js";

const { connector, tracker: say } = WORDS.settings;

type Typed = Signal<Record<string, string>>;

interface Answering {
  ask: TrackerAsk;
  typed: Typed;
  /** What stands there while nothing is chosen. */
  now?: string;
}

function Answer({ ask, typed, now }: Answering) {
  const { name, field, options, help, required } = ask;
  const common = {
    value: typed.value[field] ?? "",
    // Its label is no child of it where the value was learned.
    "aria-label": now === undefined ? undefined : withoutHidden(name),
    "aria-describedby": help ? `help-${field}` : undefined,
  };
  const keep = (value: string) => (typed.value = { ...typed.value, [field]: value });
  if (options.length === 0)
    return <input {...common} maxLength={500} onInput={(event) => keep(event.currentTarget.value)} />;
  return (
    <select {...common} onChange={(event) => keep(event.currentTarget.value)}>
      <option value="">{now ?? (required ? say.choose : say.leaveOut)}</option>
      {options.map(({ label }, place) =>
        label === now ? null : (
          <option key={place} value={place}>
            {withoutHidden(label)}
          </option>
        ),
      )}
    </select>
  );
}

function Asks({ asks, typed }: { asks: TrackerAsk[]; typed: Typed }) {
  if (asks.length === 0) return null;
  return (
    <>
      <p>{say.needs}</p>
      {asks.map((ask) => (
        <div key={ask.field}>
          <Field label={withoutHidden(ask.name)}>
            <Answer ask={ask} typed={typed} />
          </Field>
          {ask.help && (
            <p class="note" id={`help-${ask.field}`}>
              {withoutHidden(ask.help)}
            </p>
          )}
        </div>
      ))}
    </>
  );
}

function Learned({ learned, typed }: Pick<TrackerProposal, "learned"> & { typed: Typed }) {
  if (learned.length === 0) return null;
  return (
    <>
      <h5 class="label">{say.learned}</h5>
      <Facts className="whole">
        {learned.map(({ at, name, says, from, other }) => (
          <Fact key={`${at} ${name}`} term={withoutHidden(name)}>
            {other ? <Answer ask={other} typed={typed} now={withoutHidden(says)} /> : withoutHidden(says)}
            <p class="note">{say.source(withoutHidden(from))}</p>
          </Fact>
        ))}
      </Facts>
    </>
  );
}

interface Shown {
  proposal: TrackerProposal;
  isLearning: boolean;
  destination: Overview["destination"];
}

export function Proposal({ proposal, isLearning, destination }: Shown) {
  const store = useStore();
  const typed = useSignal<Record<string, string>>({});
  const card = useRef<HTMLElement>(null);
  // It comes seconds after the click, and the list above it can be long.
  useEffect(() => card.current?.scrollIntoView({ block: "nearest" }), []);
  const { from, tool, fields, asks, learned } = proposal;
  const name = shownName(from.name);
  const made = pickedChange(proposal, typed.value, destination.options);
  const isUsed = useSignal(false);
  // Picked again, it may bring other fields than those in use, and then there is still something to say yes to.
  const isSame = made && JSON.stringify(destination.tracker?.fields) === JSON.stringify(made.fields);
  if (made && destination.id === made.id && (isUsed.value || isSame)) {
    return (
      <div class="card">
        <p role="status">{say.done(name)}</p>
        <TestIssue isMain />
      </div>
    );
  }
  const use = () => {
    if (!made) return;
    change(store, made.changes);
    isUsed.value = true;
  };
  const isLearned = (field: string) => learned.some(({ at }) => at === field);
  return (
    <article class="card" ref={card} aria-label={say.ready(name)}>
      <h4 class="card-title">{say.ready(name)}</h4>
      <Facts className="whole">
        <Fact term={say.tool}>{tool}</Fact>
        {Object.entries(fields).map(([field, mapping]) =>
          isLearned(field) ? null : (
            <Fact key={field} term={field}>
              {describeMapping(mapping)}
            </Fact>
          ),
        )}
      </Facts>
      <Learned learned={learned} typed={typed} />
      <Wait text={isLearning ? say.learning : undefined} />
      <Asks asks={asks} typed={typed} />
      <div class="buttons">
        <button type="button" class="main" disabled={!made} onClick={use}>
          {say.use}
        </button>
      </div>
      <p class="note">{connector.after}</p>
    </article>
  );
}
