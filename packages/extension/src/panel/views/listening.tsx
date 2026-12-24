/** While you talk: your words as they arrive, the marks you make, and how to send or throw away. */
import type { Mark } from "@exploroo/protocol";
import { Drawing } from "../../design/icons.js";
import { MarkTag } from "../../design/kind.js";
import type { Capture } from "../link.js";
import { useStore } from "../parts/context.js";
import { SaidWords } from "../parts/said.js";
import { WORDS } from "../words.js";

const { listening: say } = WORDS;

function MarkRow({ mark }: { mark: Mark }) {
  const { name, role, around } = mark.target;
  const label = around?.label && around.label !== name ? around.label : undefined;
  return (
    <li class="mark-row">
      <MarkTag number={mark.number} large />
      <span>{label ?? name}</span>
      <span class="fact">{label ? `${role} · ${name}` : role}</span>
    </li>
  );
}

function LiveWords({ text }: { text: string }) {
  if (!text) return <p class="said said-live">{say.start}</p>;
  return (
    <p class="said said-live">
      “<SaidWords text={text} />
      <span class="caret" aria-hidden="true" />
    </p>
  );
}

export function Listening({ capture }: { capture: Capture }) {
  const store = useStore();
  const { replies } = store.model.value;
  const heard = replies.findLast(({ from, remarkId }) => from === "you" && remarkId === capture.remarkId);
  return (
    <>
      <section class="group">
        <h2 class="label">{say.saying}</h2>
        <LiveWords text={heard?.text ?? ""} />
        <Drawing of={capture.hearing ? "heard" : "quiet"} />
        <p class={capture.hearing ? "unseen" : "note"}>{capture.hearing ? say.hears : say.silent}</p>
      </section>
      <section class="group">
        <h2 class="label">{say.marked}</h2>
        {capture.marks.length === 0 && <p>{say.noMarks}</p>}
        <ul class="rows">
          {capture.marks.map((mark) => (
            <MarkRow key={mark.number} mark={mark} />
          ))}
        </ul>
      </section>
      <p class="answer">{store.isLatched.value ? say.latched : say.holding}</p>
      <p class="note at-end">{say.private}</p>
    </>
  );
}
