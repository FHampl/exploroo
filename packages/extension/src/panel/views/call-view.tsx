/** What leaves with an approval: a call in a few lines with its full request folded, or the whole text of a file. */
import type { Draft } from "@exploroo/protocol";
import { noteUnder, readCall, type Says } from "../call.js";
import { CodeBox } from "../parts/code-box.js";
import { useStore } from "../parts/context.js";
import { Fact, Facts } from "../parts/facts.js";
import { visible } from "../safe.js";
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

interface Call {
  draft: Draft;
  preview: string;
  /** What the exact text is called for a screen reader. */
  label?: string;
}

export function CallView({ draft, preview, label = say.preview }: Call) {
  const lines = readCall(preview, saysOf(useStore(), draft));
  if (!lines) return <CodeBox label={label} text={preview} />;
  const note = noteUnder(preview);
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
      {note && <p class="note">{visible(note)}</p>}
      <details>
        <summary>{say.fullRequest}</summary>
        <CodeBox label={label} text={preview} />
      </details>
    </div>
  );
}
