/** The two-column list of a card: an italic pencil term and what it says. */
import type { ComponentChildren } from "preact";

export function Facts({ children, className = "" }: { children: ComponentChildren; className?: string }) {
  return <dl class={`facts ${className}`}>{children}</dl>;
}

export function Fact({ term, children }: { term: string; children: ComponentChildren }) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </>
  );
}
