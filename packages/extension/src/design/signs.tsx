/** The five states and the tally: each has its own shape and its word, so colour is never the only sign. */
import type { StateName } from "@exploroo/protocol";
import { DOTS, TALLY, TALLY_HEIGHT, tallyWidth } from "./shapes.js";

const GROUP = 32;

const strokesOf = (count: number) => TALLY.slice(0, count).join("");

/** Tally strokes in groups of five. Decorative: the words beside it say the number. */
export function Tally({ count }: { count: number }) {
  const shown = Math.min(count, 20);
  const groups = Array.from({ length: Math.ceil(shown / 5) }, (_, index) => ({
    at: index * GROUP,
    path: strokesOf(shown - index * 5),
  }));
  const last = shown % 5 || 5;
  const width = (groups.length - 1) * GROUP + tallyWidth(last);
  return (
    <svg
      class="stroke"
      viewBox={`0 0 ${width} ${TALLY_HEIGHT}`}
      width={width}
      height={TALLY_HEIGHT}
      stroke-width="1.8"
      aria-hidden="true"
    >
      {groups.map((group) => (
        <path key={group.at} d={group.path} transform={`translate(${group.at} 0)`} />
      ))}
    </svg>
  );
}

export function Dots() {
  return (
    <svg class="dots" viewBox="0 0 22 10" width="22" height="10" aria-hidden="true">
      {DOTS.map((dot) => (
        <circle key={dot.cx} {...dot} />
      ))}
    </svg>
  );
}

export function StateSign({ state, word, waiting }: { state: StateName; word: string; waiting: number }) {
  return (
    <div class="state">
      {state === "thinking" && <Dots />}
      {state === "waiting" && <Tally count={Math.max(1, waiting)} />}
      {(state === "off" || state === "on" || state === "listening") && (
        <span class={`sign sign-${state}`} aria-hidden="true" />
      )}
      <span>{word}</span>
    </div>
  );
}
