/** While a session is on: the latest remark, what needs you, the draft on the desk, and what was logged. */
import type { StateMessage } from "@exploroo/protocol";
import { useRef } from "preact/hooks";
import { useStore } from "../parts/context.js";
import { useFollowing } from "../parts/follow.js";
import { HealthNote, VoiceInstall } from "../parts/health.js";
import { type Exchange, exchanges, loggedDrafts, withoutLive } from "../reading.js";
import type { Store } from "../store.js";
import { WORDS } from "../words.js";
import { AskCard } from "./ask-card.js";
import { Desk } from "./desk.js";
import { DiskLine } from "./disk-line.js";
import { ExchangeView, Thinking } from "./exchange.js";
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

/** Everything said so far stays open, like any conversation. What is on the desk is shown there instead. */
function Before({ exchanges: before }: { exchanges: Exchange[] }) {
  return (
    <>
      {before.map((exchange) => (
        <ExchangeView key={exchange.id} exchange={exchange} />
      ))}
    </>
  );
}

/** Changes with whatever is worth bringing into view. */
function newsIn(store: Store, latest: Exchange | undefined, drafting: number): string {
  const { asks } = store.model.value;
  const length = latest?.exploroo.reduce((sum, { text }) => sum + text.length, 0);
  return JSON.stringify([
    latest?.id,
    latest?.you.length,
    length,
    store.selectedId.value,
    drafting > 0,
    asks.length,
  ]);
}

/**
 * What to bring into view: what was said last, or the draft that has opened since, such as the next one after "approve
 * it". `said` is the last exchange.
 */
function usePlace(said: string | undefined, selected: string | undefined) {
  const newest = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const opened = useRef<{ draft?: string | undefined; after?: string | undefined }>({});
  if (opened.current.draft !== selected) opened.current = { draft: selected, after: said };
  const isDraftNewer = selected !== undefined && said !== undefined && opened.current.after === said;
  return { newest, desk, target: isDraftNewer ? desk : newest };
}

export function Conversation({ state }: { state: StateMessage }) {
  const store = useStore();
  const model = store.model.value;
  const said = exchanges(withoutLive(model, store.capture.value?.remarkId));
  const latest = said.at(-1);
  const selected = store.chosen.value ? undefined : store.selected.value;
  const onDesk = said.filter(({ id }) => selected?.remarkIds.includes(id));
  const others = said.filter((exchange) => !onDesk.includes(exchange));
  const isOnDesk = latest !== undefined && onDesk.includes(latest);
  const logged = <Logged drafts={loggedDrafts(model)} />;
  const { newest, desk, target } = usePlace(latest?.id, selected?.id);
  const { isBehind, catchUp } = useFollowing(target, newsIn(store, latest, state.drafting));
  return (
    <>
      {store.isOutside.value && <Outside overview={state.overview} />}
      <Unhealthy state={state} />
      {isUntouched(store, state) && !store.isOutside.value && <FirstRemark />}
      <Before exchanges={isOnDesk ? others : others.slice(0, -1)} />
      <div class="flow" ref={newest}>
        {latest && !isOnDesk && <ExchangeView exchange={latest} />}
        <Thinking drafting={state.drafting} />
        {model.asks.map((ask) => (
          <AskCard key={ask.id} ask={ask} />
        ))}
        {!selected && logged}
        <div class="flow" ref={desk}>
          <Desk answers={onDesk.flatMap(({ exploroo }) => exploroo)} />
        </div>
        {selected && logged}
      </div>
      {isBehind.value && (
        <button type="button" class="side latest" onClick={catchUp}>
          {WORDS.talk.latest}
        </button>
      )}
      <DiskLine disk={state.overview.disk} isOn />
    </>
  );
}
