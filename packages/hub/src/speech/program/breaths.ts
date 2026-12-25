/** Cuts the sounds of a reply into pieces the model takes. A short first one is heard while the next is being made. */

/** The model takes 510 signs. */
const MOST = 400;
/** A sentence longer than this is worth a cut at its first pause. */
const LONG = 70;
/** A shorter piece sounds chopped off. */
const SHORTEST = 18;
const SENTENCE_END = /(?<=[.!?…])\s+/;

/** Where the first pause after a few words ends, or 0. */
function firstPause(sounds: string): number {
  if (sounds.length <= LONG) return 0;
  for (const { index, 0: pause } of sounds.matchAll(/[,;:]\s+/g)) {
    const end = index + pause.length;
    if (end >= SHORTEST && sounds.length - end >= SHORTEST) return end;
  }
  return 0;
}

function* shortEnough(sounds: string): Generator<string> {
  let rest = sounds;
  while (rest.length > MOST) {
    const part = rest.slice(0, MOST);
    const pause = Math.max(part.lastIndexOf(", "), part.lastIndexOf("; "), part.lastIndexOf(": "));
    const end = pause > SHORTEST ? pause + 1 : part.lastIndexOf(" ");
    yield rest.slice(0, end > 0 ? end : MOST);
    rest = rest.slice(end > 0 ? end : MOST).trim();
  }
  if (rest) yield rest;
}

export function breaths(sounds: string): string[] {
  const [first = "", ...others] = sounds.split(SENTENCE_END);
  const cut = firstPause(first);
  const parts = cut > 0 ? [first.slice(0, cut).trim(), first.slice(cut), ...others] : [first, ...others];
  return parts.flatMap((part) => [...shortEnough(part)]);
}
