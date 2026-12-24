/** Before a session: what it will use, the one button that starts it, and what happens while it is on. */
import type { Overview } from "@exploroo/protocol";
import { start } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Fact, Facts } from "../parts/facts.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";
import { Desk } from "./desk.js";

const { off } = WORDS;

type Health = Overview["ai"]["health"];

/** Said only when something needs doing. A part that works stays quiet. */
export function HealthNote({ health }: { health: Health }) {
  if (health.ready) return null;
  return (
    <span class="health">
      {health.says} {health.fix}
    </span>
  );
}

/** "en" becomes "English", in the panel's own language. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function WillUse({ overview, site }: { overview: Overview; site: string | undefined }) {
  const { ai, destination, voice } = overview;
  return (
    <Facts className="uses">
      <Fact term={off.site}>{site ? <span class="site">{site}</span> : off.noPage}</Fact>
      <Fact term={off.ai}>
        {ai.label} <HealthNote health={ai.health} />
      </Fact>
      <Fact term={off.issues}>
        {destination.label}, {off.issuesGo[destination.approval]} <HealthNote health={destination.health} />
      </Fact>
      <Fact term={off.voice}>
        {off.onDevice(languageName(voice.language))} <HealthNote health={voice.health} />
      </Fact>
    </Facts>
  );
}

export function Off({ overview }: { overview: Overview }) {
  const store = useStore();
  const origin = store.page.value?.place.origin;
  const site = origin?.replace(/^https?:\/\//, "");
  return (
    <>
      <p class="lead">{off.lead}</p>
      {store.drafts.value.length > 0 && <Desk />}
      <section class="group">
        <h2 class="label">{off.willUse}</h2>
        <WillUse overview={overview} site={site} />
        <button type="button" class="link" onClick={() => (store.screen.value = "settings")}>
          {off.change}
        </button>
      </section>
      <div class="group">
        <button
          type="button"
          class="main wide"
          disabled={!canAct(store) || !origin || store.isStarting.value}
          onClick={() => start(store)}
        >
          {store.isStarting.value ? off.starting : off.start}
        </button>
        {store.notice.value && <p role="alert">{store.notice.value}</p>}
        {origin && site && !overview.sites.includes(origin) && !store.notice.value && (
          <p class="note">{off.willAsk(site)}</p>
        )}
      </div>
      <section class="group">
        <h2 class="label">{off.whileOn}</h2>
        <ul class="steps">
          {off.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
