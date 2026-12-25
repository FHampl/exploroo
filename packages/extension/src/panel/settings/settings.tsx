/** The settings page: one line for each thing a person may change, with how it is now. One opens at a time. */
import type { Overview } from "@exploroo/protocol";
import { useState } from "preact/hooks";
import { Command } from "../parts/command.js";
import { useStore } from "../parts/context.js";
import { canAct } from "../store.js";
import { Changed } from "../views/exchange.js";
import { WORDS } from "../words.js";
import { DiskCap, Voice } from "./basics.js";
import { IssueWords } from "./issue-words.js";
import { Section } from "./section.js";
import { Sites } from "./sites.js";
import { AiChoice, DestinationChoice } from "./uses.js";

const { settings: say } = WORDS;

type Part = "destination" | "ai" | "voice";

/** Something to do comes first. Otherwise every line is closed. */
function firstToOpen({ ai, destination, voice }: Overview, isAddingTracker: boolean): Part | undefined {
  if (isAddingTracker || !destination.health.ready) return "destination";
  if (!ai.health.ready) return "ai";
  return voice.health.ready ? undefined : "voice";
}

function RecentChanges() {
  const made = useStore().model.value.replies.flatMap(({ undo }) => (undo ? [undo] : []));
  if (made.length === 0) return null;
  return (
    <section class="group">
      <h3 class="label">{say.recent}</h3>
      {made.toReversed().map((change) => (
        <Changed key={change.changeId} made={change} />
      ))}
    </section>
  );
}

export function Settings({ overview }: { overview: Overview }) {
  const store = useStore();
  const [first] = useState(() => firstToOpen(overview, store.model.value.trackers !== undefined));
  return (
    <>
      <div class="settings-top">
        <h2 class="lead">{say.title}</h2>
        <button type="button" class="link" onClick={() => (store.screen.value = "session")}>
          {say.back}
        </button>
      </div>
      {!canAct(store) && <p role="status">{say.waitForLink}</p>}
      <div class="settings">
        <fieldset disabled={!canAct(store)}>
          <DestinationChoice destination={overview.destination} isOpen={first === "destination"} />
          <AiChoice ai={overview.ai} isOpen={first === "ai"} />
          <Voice voice={overview.voice} isOpen={first === "voice"} />
          <Sites sites={overview.sites} />
          <IssueWords now={overview} />
          <DiskCap disk={overview.disk} />
        </fieldset>
        <Section title={say.file.title}>
          <p>{say.file.how}</p>
          <Command text={overview.settingsFile} />
        </Section>
      </div>
      <RecentChanges />
      <p class="note">{say.intro}</p>
    </>
  );
}
