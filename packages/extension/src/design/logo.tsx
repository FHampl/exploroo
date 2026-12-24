/** The handwritten logo: the full word for the panel, the short form for small places. */
import { MONOGRAM, WORDMARK } from "./logo-outlines.js";

function Drawn({ outline, className }: { outline: typeof WORDMARK; className: string }) {
  return (
    <svg class={className} viewBox={outline.viewBox} role="img" aria-label="Exploroo">
      <path d={outline.ink} />
      <path class="dot" d={outline.dot} />
    </svg>
  );
}

export const Logo = () => <Drawn outline={WORDMARK} className="logo" />;
export const Monogram = () => <Drawn outline={MONOGRAM} className="monogram" />;
