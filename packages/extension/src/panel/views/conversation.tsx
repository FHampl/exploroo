/** While a session is on: the latest remark, what needs you, the draft on the desk, and what was logged. */
import type { StateMessage } from "@exploroo/protocol";
import { useStore } from "../parts/context.js";
import { HealthNote, VoiceInstall } from "../parts/health.js";
import { exchanges, loggedDrafts } from "../reading.js";
import type { Store } from "../store.js";
import { AskCard } from "./ask-card.js";
import { Desk } from "./desk.js";
import { DiskLine } from "./disk-line.js";
import { Earlier, ExchangeView, Thinking } from "./exchange.js";
import { FirstRemark } from "./first-remark.js";
import { Logged } from "./logged.js";
import { Outside } from "./outside.js";

function isUntouched(store: Store, state: StateMessage): boolean {
  const { replies, drafts, asks } = store.model.value;
  return replies.length + drafts.length + asks.length + state.drafting === 0;
}

function Unhealthy({ state }: { state: StateMessage }) {
  const { ai, destination, voice } = state.overview;
  const parts = [ai, destination, voice].filter(({ health }) => !health.ready);
  if (parts.length === 0 && voice.installing === undefined) return null;
  return (
    <section class="notice">
      {parts.map(({ health }) => (
        <HealthNote key={health.says} health={health} />
      ))}
      <VoiceInstall voice={voice} />
    </section>
  );
}

export function Conversation({ state }: { state: StateMessage }) {
  const store = useStore();
  const { replies, asks } = store.model.value;
  const all = exchanges(replies);
  const latest = all.at(-1);
  const selected = store.selected.value;
  const isOnDesk = latest !== undefined && selected?.remarkIds.includes(latest.id);
  const logged = <Logged drafts={loggedDrafts(store.model.value)} />;
  return (
    <>
      {store.isOutside.value && <Outside overview={state.overview} />}
      <Unhealthy state={state} />
      {isUntouched(store, state) && !store.isOutside.value && <FirstRemark />}
      <Earlier exchanges={all.slice(0, -1)} />
      {latest && !isOnDesk && <ExchangeView exchange={latest} />}
      <Thinking drafting={state.drafting} />
      {asks.map((ask) => (
        <AskCard key={ask.id} ask={ask} />
      ))}
      {!selected && logged}
      <Desk {...(isOnDesk && { answers: latest.exploroo })} />
      {selected && logged}
      <DiskLine disk={state.overview.disk} isOn />
    </>
  );
}
