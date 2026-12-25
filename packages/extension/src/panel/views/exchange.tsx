/** One remark in the conversation: your words, what Exploroo answered, and what it changed on the way. */
import type { ReplyMessage } from "@exploroo/protocol";
import { Drawing } from "../../design/icons.js";
import { Dots } from "../../design/signs.js";
import { forget, retry, undo } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Said } from "../parts/said.js";
import type { Exchange } from "../reading.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";

const { talk } = WORDS;

export function Changed({ made }: { made: NonNullable<ReplyMessage["undo"]> }) {
  const store = useStore();
  return (
    <div class="changed">
      <Drawing of="tick" />
      <span>{made.what}</span>
      <button
        type="button"
        class="link"
        aria-label={talk.undoOf(made.what)}
        disabled={!canAct(store) || store.busy.value.has(made.changeId)}
        onClick={() => undo(store, made.changeId)}
      >
        {talk.undo}
      </button>
    </div>
  );
}

export function Answer({ reply }: { reply: ReplyMessage }) {
  const store = useStore();
  const { remarkId } = reply;
  const isWaiting = !canAct(store) || store.busy.value.has(reply.id);
  return (
    <div class="speech">
      <span class="label label-row">
        {reply.aloud ? talk.aloud : talk.exploroo}
        {reply.aloud && <Drawing of="aloud" />}
      </span>
      <p class="answer">{reply.text}</p>
      {reply.problem && remarkId && (
        <div class="buttons">
          <button
            type="button"
            class="side"
            disabled={isWaiting}
            onClick={() => retry(store, reply.id, remarkId)}
          >
            {talk.retry}
          </button>
          <button
            type="button"
            class="link"
            disabled={isWaiting}
            onClick={() => forget(store, reply.id, remarkId)}
          >
            {talk.forget}
          </button>
        </div>
      )}
      {reply.undo && <Changed made={reply.undo} />}
    </div>
  );
}

export function ExchangeView({ exchange }: { exchange: Exchange }) {
  return (
    <>
      {exchange.you.map((reply) => (
        <Said key={reply.id} label={reply.typed ? talk.youWrote : talk.youSaid} text={reply.text} />
      ))}
      {exchange.exploroo.map((reply) => (
        <Answer key={reply.id} reply={reply} />
      ))}
    </>
  );
}

export function Earlier({ exchanges }: { exchanges: Exchange[] }) {
  if (exchanges.length === 0) return null;
  return (
    <details>
      <summary>{talk.earlier(exchanges.length)}</summary>
      <div class="flow">
        {exchanges.map((exchange) => (
          <ExchangeView key={exchange.id} exchange={exchange} />
        ))}
      </div>
    </details>
  );
}

export function Thinking({ drafting }: { drafting: number }) {
  if (drafting === 0) return null;
  return (
    <p class="thinking">
      <Dots /> {talk.thinking(drafting)}
    </p>
  );
}
