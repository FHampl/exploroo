/** What leaves with an approval: a call in a few lines with its full request folded, or the whole text of a file. */
import type { Draft } from "@exploroo/protocol";
import { readCall, type Says } from "../call.js";
import { CodeBox } from "../parts/code-box.js";
import { useStore } from "../parts/context.js";
import { Fact, Facts } from "../parts/facts.js";
import type { Store } from "../store.js";
import { WORDS } from "../words.js";

const { draft: say } = WORDS;

/** The words for values that the person chose earlier, only for the tracker this draft goes to. */
function saysOf(store: Store, { destination }: Draft): Says {
  const used = store.model.value.state?.overview.destination;
  if (used?.id !== destination.id) return {};
  const mappings = Object.values(used.tracker?.fields ?? {});
  return Object.assign({}, ...mappings.map((mapping) => ("says" in mapping ? mapping.says : {})));
}

export function CallView({ draft, preview }: { draft: Draft; preview: string }) {
  const lines = readCall(preview, saysOf(useStore(), draft));
  if (!lines) return <CodeBox label={say.preview} text={preview} />;
  return (
    <div class="call">
      <Facts>
        {lines.map(({ name, value, more }, place) => (
          <Fact key={place} term={name}>
            {value}
            {more > 0 && <span class="fact"> {say.more(more)}</span>}
          </Fact>
        ))}
      </Facts>
      <details>
        <summary>{say.fullRequest}</summary>
        <CodeBox label={say.preview} text={preview} />
      </details>
    </div>
  );
}
