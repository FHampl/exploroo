/** A person's own words in blue ink, with `[1]` drawn as the numbered tag of mark 1. */
import type { Kind } from "@exploroo/protocol";
import { MarkTag } from "../../design/kind.js";

const TAG = /\[(\d{1,2})\]/;

export function SaidWords({ text, kind = "bug" }: { text: string; kind?: Kind }) {
  // A split with one group gives words at even places and mark numbers at odd ones.
  return text
    .split(TAG)
    .map((part, place) =>
      place % 2 === 0 ? part : <MarkTag key={place} number={Number(part)} kind={kind} />,
    );
}

export function Said({ label, text, kind }: { label: string; text: string; kind?: Kind }) {
  return (
    <div class="speech speech-yours">
      <span class="label">{label}</span>
      <p class="said">
        “<SaidWords text={text.trim()} {...(kind && { kind })} />”
      </p>
    </div>
  );
}
