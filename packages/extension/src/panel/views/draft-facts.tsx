/** What an issue says, as a list: on the card before it leaves, and in the logged list after. */
import type { Draft } from "@exploroo/protocol";
import type { ComponentChildren } from "preact";
import { Fact, Facts } from "../parts/facts.js";
import { WORDS } from "../words.js";

const { draft: say } = WORDS;

/** The steps the AI wrote, or the path itself when it wrote none. */
function pathOf({ text, path }: Draft): string {
  if (text.steps.length > 0) return text.steps.join(", ");
  return path
    .slice(-8)
    .map(({ target, place }) => target?.name || place.title)
    .join(", ");
}

/** The children are the evidence, which looks different before and after the issue left. */
export function DraftFacts({ draft, children }: { draft: Draft; children: ComponentChildren }) {
  const { text } = draft;
  const path = pathOf(draft);
  return (
    <Facts>
      <Fact term={say.happened}>{text.happened}</Fact>
      {text.expected && <Fact term={say.expected}>{text.expected}</Fact>}
      {path && <Fact term={say.path}>{path}</Fact>}
      {text.priority !== "normal" && <Fact term={say.priority}>{WORDS.priorities[text.priority]}</Fact>}
      {text.labels.length > 0 && <Fact term={say.labels}>{text.labels.join(", ")}</Fact>}
      <Fact term={say.evidence}>{children}</Fact>
      {draft.staysBehind.length > 0 && <Fact term={say.stays}>{draft.staysBehind.join(" ")}</Fact>}
    </Facts>
  );
}
