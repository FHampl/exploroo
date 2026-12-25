/** Adding a tracker: pick a connector that the AI already has, see what Exploroo read, and say yes once. */
import type { FoundConnector, Overview, TrackerProposal } from "@exploroo/protocol";
import { useSignal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { change, findTrackers, readTracker } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Fact, Facts } from "../parts/facts.js";
import { TRACKERS } from "../store.js";
import { Field } from "../views/draft-editor.js";
import { WORDS } from "../words.js";
import { ConnectorForm } from "./connector-form.js";
import { describeMapping, folderName, pickedChange, shownName } from "./picked.js";

const { connector, tracker: say } = WORDS.settings;

type Destination = Overview["destination"];

function Row({ one, isBusy }: { one: FoundConnector; isBusy: boolean }) {
  const store = useStore();
  const name = shownName(one.name);
  return (
    <li class="option">
      <span>
        {name} {one.folder && <span class="note">{say.from(folderName(one.folder))}</span>}
      </span>
      {one.signedOut ? (
        <span class="note">{say.signedOut}</span>
      ) : (
        <button
          type="button"
          class="link"
          disabled={isBusy}
          aria-label={say.pickNamed(name)}
          onClick={() => readTracker(store, one)}
        >
          {say.pick}
        </button>
      )}
    </li>
  );
}

function Proposal({ proposal, destination }: { proposal: TrackerProposal; destination: Destination }) {
  const store = useStore();
  const typed = useSignal<Record<string, string>>({});
  const card = useRef<HTMLElement>(null);
  // It comes seconds after the click, and the list above it can be long.
  useEffect(() => card.current?.scrollIntoView({ block: "nearest" }), []);
  const { from, tool, fields, missing } = proposal;
  const name = shownName(from.name);
  const made = pickedChange(proposal, typed.value, destination.options);
  if (made && destination.id === made.id) return <p role="status">{say.done(name)}</p>;
  return (
    <article class="card" ref={card} aria-label={say.ready(name)}>
      <h4 class="card-title">{say.ready(name)}</h4>
      <Facts className="whole">
        <Fact term={say.tool}>{tool}</Fact>
        {Object.entries(fields).map(([field, mapping]) => (
          <Fact key={field} term={field}>
            {describeMapping(mapping)}
          </Fact>
        ))}
      </Facts>
      {missing.length > 0 && <p>{say.needs}</p>}
      {missing.map((field) => (
        <Field key={field} label={field}>
          <input
            value={typed.value[field] ?? ""}
            maxLength={500}
            onInput={(event) => (typed.value = { ...typed.value, [field]: event.currentTarget.value })}
          />
        </Field>
      ))}
      <div class="buttons">
        <button
          type="button"
          class="main"
          disabled={!made}
          onClick={() => made && change(store, made.changes)}
        >
          {say.use}
        </button>
      </div>
      <p class="note">{connector.after}</p>
    </article>
  );
}

function Picking({ destination }: { destination: Destination }) {
  const store = useStore();
  const { busy, found, picked, proposal, problem } = store.model.value.trackers ?? {};
  const isBusy = busy !== undefined || store.busy.value.has(TRACKERS);
  return (
    <>
      <p class="note">{say.intro}</p>
      {found && found.length > 0 && (
        <ul class="rows">
          {found.map((one) => (
            <Row key={`${one.folder} ${one.name}`} one={one} isBusy={isBusy} />
          ))}
        </ul>
      )}
      {found?.length === 0 && !busy && !problem && <p>{say.none}</p>}
      <p role="status">
        {busy === "finding" && say.finding}
        {busy === "reading" && picked && say.reading(shownName(picked.name))}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {proposal && <Proposal key={JSON.stringify(proposal)} proposal={proposal} destination={destination} />}
      {found && (
        <button type="button" class="link" disabled={isBusy} onClick={() => findTrackers(store)}>
          {say.again}
        </button>
      )}
    </>
  );
}

export function PickTracker({ destination }: { destination: Destination }) {
  const store = useStore();
  const look = (event: Event) => {
    const { trackers } = store.model.value;
    if ((event.currentTarget as HTMLDetailsElement).open && !trackers?.found) findTrackers(store);
  };
  return (
    // Open again after a visit to the drafts, with what was found.
    <details open={store.model.value.trackers !== undefined} onToggle={look}>
      <summary>{connector.open}</summary>
      <div class="flow">
        <Picking destination={destination} />
        <ConnectorForm />
      </div>
    </details>
  );
}
