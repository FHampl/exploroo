/** The kind of an issue in its ink, and the numbered tag that ties a mark to the words. */
import type { Kind } from "@exploroo/protocol";

export function KindWord({ kind, word, drawn = false }: { kind: Kind; word: string; drawn?: boolean }) {
  return <span class={`kind kind-${kind} ${drawn ? "kind-drawn" : ""}`}>{word}</span>;
}

export function MarkTag({
  number,
  kind = "bug",
  large = false,
}: {
  number: number;
  kind?: Kind;
  large?: boolean;
}) {
  return (
    <span class={`tag tag-${kind} ${large ? "tag-large" : ""}`}>
      <span class="unseen">mark </span>
      {number}
    </span>
  );
}
