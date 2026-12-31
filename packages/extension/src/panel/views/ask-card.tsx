/** What the AI may not decide alone: a question for you, a guarded change, or a plug-in to install. */
import type { AskMessage } from "@exploroo/protocol";
import { useLayoutEffect, useRef } from "preact/hooks";
import { answerAsk } from "../actions.js";
import { CodeBox } from "../parts/code-box.js";
import { useStore } from "../parts/context.js";
import { Fact, Facts } from "../parts/facts.js";
import { describeValue } from "../safe.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";
import { REMARK_FIELD } from "./composer.js";

type Change = Extract<AskMessage, { kind: "change" }>;
type Plugin = Extract<AskMessage, { kind: "plugin" }>;

const { ask: say } = WORDS;

function Changes({ ask }: { ask: Change }) {
  return ask.changes.map(({ path, value, before }) => (
    <div key={path.join(".")} class="change">
      <p class="fact">{path.join(" › ")}</p>
      <Facts className="whole">
        <Fact term={say.before}>{describeValue(before, say.value)}</Fact>
        <Fact term={say.after}>{describeValue(value, say.value)}</Fact>
      </Facts>
    </div>
  ));
}

const namesOf = (names: string[]) => names.join(", ") || say.nothing;

/** What Exploroo calls by itself, one moment on each line. */
function momentsOf({ remark, issue, logged }: Plugin["runs"]): string {
  const lines = [
    remark && say.moments.remark(remark),
    issue && say.moments.issue(issue),
    logged && say.moments.logged(logged),
  ];
  return lines.filter(Boolean).join("\n") || say.runsNever;
}

function PluginDetail({ ask }: { ask: Plugin }) {
  return (
    <>
      <Facts>
        <Fact term={say.receives}>{namesOf(ask.receives)}</Fact>
        <Fact term={say.mayCall}>{namesOf(ask.tools)}</Fact>
        <Fact term={say.runs}>{momentsOf(ask.runs)}</Fact>
      </Facts>
      {ask.runs.issue && <p>{say.addsPlace}</p>}
      <p class="outcome">
        <strong>{say.reaches}</strong> {ask.warning}
      </p>
      <span class="label">{say.code}</span>
      <CodeBox label={say.code} text={ask.code} />
    </>
  );
}

function Question({ ask }: { ask: AskMessage }) {
  const store = useStore();
  return (
    <>
      <p class="note">{say.talkToo}</p>
      <div class="buttons">
        <button type="button" class="main" onClick={() => document.getElementById(REMARK_FIELD)?.focus()}>
          {say.type}
        </button>
        <button
          type="button"
          class="side"
          disabled={!canAct(store) || store.busy.value.has(ask.id)}
          onClick={() => answerAsk(store, ask, false)}
        >
          {say.skip}
        </button>
      </div>
    </>
  );
}

function YesOrNo({ ask }: { ask: Change | Plugin }) {
  const store = useStore();
  const isStuck = !canAct(store) || store.busy.value.has(ask.id);
  return (
    <>
      <div class="buttons">
        <button type="button" class="main" disabled={isStuck} onClick={() => answerAsk(store, ask, true)}>
          {ask.kind === "plugin" ? say.install : say.approve}
        </button>
        <button type="button" class="side" disabled={isStuck} onClick={() => answerAsk(store, ask, false)}>
          {say.decline}
        </button>
      </div>
      <p class="note">{say.yoursAlone}</p>
    </>
  );
}

const SETTLE_MS = 600;

/** A card that has just moved under a resting pointer takes no click yet, so a second click cannot say yes unread. */
export function settle(card: HTMLElement): void {
  card.style.pointerEvents = "none";
  setTimeout(() => {
    card.style.pointerEvents = "";
  }, SETTLE_MS);
}

export const cardOf = ({ id }: AskMessage) => `ask-${id}`;

export function AskCard({ ask }: { ask: AskMessage }) {
  const card = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (card.current) settle(card.current);
  }, []);
  return (
    <article ref={card} class="card" id={cardOf(ask)} tabIndex={-1} aria-label={ask.title}>
      <span class="label">{ask.kind === "question" ? say.question : say.needsApproval}</span>
      <h2 class="card-title">{ask.title}</h2>
      {ask.why && (
        <Facts>
          <Fact term={say.why}>{ask.why}</Fact>
        </Facts>
      )}
      {ask.kind === "change" && <Changes ask={ask} />}
      {ask.kind === "plugin" && <PluginDetail ask={ask} />}
      {ask.kind === "question" ? <Question ask={ask} /> : <YesOrNo ask={ask} />}
    </article>
  );
}
