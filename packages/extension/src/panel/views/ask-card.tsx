/** What the AI may not decide alone: a question for you, a guarded change, or a plug-in to install. */
import type { AskMessage } from "@exploroo/protocol";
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
      <Facts>
        <Fact term={say.before}>{describeValue(before, say.value)}</Fact>
        <Fact term={say.after}>{describeValue(value, say.value)}</Fact>
      </Facts>
    </div>
  ));
}

function PluginDetail({ ask }: { ask: Plugin }) {
  return (
    <>
      <Facts>
        <Fact term={say.receives}>{ask.receives.join(", ") || say.nothing}</Fact>
        <Fact term={say.mayCall}>{ask.tools.join(", ") || say.nothing}</Fact>
      </Facts>
      <p class="outcome">{ask.warning}</p>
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

export function AskCard({ ask }: { ask: AskMessage }) {
  return (
    <article class="card" aria-label={ask.title}>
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
