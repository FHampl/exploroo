/** The settings page: everything a person may change, in the order they are likely to need it. */
import type { Overview } from "@exploroo/protocol";
import { Command } from "../parts/command.js";
import { useStore } from "../parts/context.js";
import { canAct } from "../store.js";
import { Changed } from "../views/exchange.js";
import { WORDS } from "../words.js";
import { DiskCap, Sites, Voice } from "./basics.js";
import { IssueWords } from "./issue-words.js";
import { PickTracker } from "./pick-tracker.js";
import { Section } from "./section.js";
import { AiChoice, DestinationChoice } from "./uses.js";

const { settings: say } = WORDS;

function RecentChanges() {
  const made = useStore().model.value.replies.flatMap(({ undo }) => (undo ? [undo] : []));
  return (
    <Section title={say.recent.title}>
      {made.length === 0 && <p class="note">{say.recent.none}</p>}
      {made.toReversed().map((change) => (
        <Changed key={change.changeId} made={change} />
      ))}
    </Section>
  );
}

export function Settings({ overview }: { overview: Overview }) {
  const store = useStore();
  return (
    <>
      <div class="settings-top">
        <h2 class="lead">{say.title}</h2>
        <button type="button" class="link" onClick={() => (store.screen.value = "session")}>
          {say.back}
        </button>
      </div>
      <p class="note">{say.intro}</p>
      {!canAct(store) && <p role="status">{say.waitForLink}</p>}
      <fieldset class="flow" disabled={!canAct(store)}>
        <AiChoice ai={overview.ai} />
        <DestinationChoice destination={overview.destination} />
        <PickTracker destination={overview.destination} />
        <Sites sites={overview.sites} />
        <Voice voice={overview.voice} />
        <IssueWords now={overview} />
        <DiskCap disk={overview.disk} />
        <RecentChanges />
      </fieldset>
      <Section title={say.file.title}>
        <p>{say.file.how}</p>
        <Command text={overview.settingsFile} />
      </Section>
    </>
  );
}
