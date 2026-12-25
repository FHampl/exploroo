/** Adding a tracker: pick a connector that the AI already has, see what Exploroo read, and say yes once. */
import type { FoundConnector, Overview } from "@exploroo/protocol";
import { findTrackers, readTracker } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Wait } from "../parts/wait.js";
import { TRACKERS } from "../store.js";
import { WORDS } from "../words.js";
import { ConnectorForm } from "./connector-form.js";
import { folderName, shownName } from "./picked.js";
import { Proposal } from "./proposal.js";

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

/** Never quiet: it is looking, it is reading, it went wrong, or no answer came. */
function Progress({ isAsking }: { isAsking: boolean }) {
  const store = useStore();
  const { busy, found, picked, problem } = store.model.value.trackers ?? {};
  const wrong = problem ?? (store.unanswered.value.has(TRACKERS) ? say.silent : undefined);
  const isFinding = busy === "finding" || (isAsking && !found);
  const reading = busy === "reading" && picked ? say.reading(shownName(picked.name)) : undefined;
  return (
    <>
      <Wait text={isFinding ? say.finding : reading} />
      {wrong && <p role="alert">{wrong}</p>}
    </>
  );
}

function Picking({ destination }: { destination: Destination }) {
  const store = useStore();
  const { busy, found, proposal, problem } = store.model.value.trackers ?? {};
  const isAsking = store.busy.value.has(TRACKERS);
  const isBusy = busy !== undefined || isAsking;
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
      <Progress isAsking={isAsking} />
      {proposal && (
        // The same card while more is learned, so nothing that was typed is lost.
        <Proposal
          key={JSON.stringify([proposal.from, proposal.tool])}
          proposal={proposal}
          isLearning={busy === "learning"}
          destination={destination}
        />
      )}
      {!(isBusy && !found) && (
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
    <details class="adding" open={store.model.value.trackers !== undefined} onToggle={look}>
      <summary>{connector.open}</summary>
      <div class="flow">
        <Picking destination={destination} />
        <ConnectorForm />
      </div>
    </details>
  );
}
