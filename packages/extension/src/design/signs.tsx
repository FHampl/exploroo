/** The five states and the tally: each has its own shape and its word, so colour is never the only sign. */
import type { StateName } from "@exploroo/protocol";

const STROKES = [
  "M4 2.500c.6 4.600.2 9-.4 13",
  "M11 2c.8 4.800.4 9.400-.2 13.600",
  "M18 2.800c.5 4.400.4 8.600-.3 12.700",
  "M25 2.200c.7 4.700.3 9.200-.3 13.400",
];
const CROSSING = "M.5 14.500C9 11 18 7.500 28 4";
const GROUP = 32;

function strokesOf(count: number): string {
  const inGroup = STROKES.slice(0, Math.min(count, 4)).join("");
  return count >= 5 ? inGroup + CROSSING : inGroup;
}

/** Tally strokes in groups of five. Decorative: the words beside it say the number. */
export function Tally({ count }: { count: number }) {
  const shown = Math.min(count, 20);
  const groups = Array.from({ length: Math.ceil(shown / 5) }, (_, index) => ({
    at: index * GROUP,
    path: strokesOf(shown - index * 5),
  }));
  const last = shown % 5 || 5;
  const width = (groups.length - 1) * GROUP + (last >= 4 ? 29 : last * 7 + 5);
  return (
    <svg
      class="stroke"
      viewBox={`0 0 ${width} 18`}
      width={width}
      height="18"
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
      <circle cx="3.5" cy="5" r="2.1" />
      <circle cx="11" cy="5.5" r="2.5" />
      <circle cx="18.5" cy="4.6" r="2" />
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
