/** The handwritten logo. */
import { WORDMARK } from "./logo-outlines.js";

export const Logo = () => (
  <svg class="logo" viewBox={WORDMARK.viewBox} role="img" aria-label="Exploroo">
    <path d={WORDMARK.ink} />
    <path class="dot" d={WORDMARK.dot} />
  </svg>
);
