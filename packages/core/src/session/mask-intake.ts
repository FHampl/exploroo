/** The hub's own redaction of what a surface sends, before memory, the AI and the disk get it (SEC-5.c). */
import type { Mark, Place, Step, Target, Trouble, Words } from "@exploroo/protocol";
import { HIDDEN, mask } from "../context/mask.js";

const SHORT = 300;

/** Masked text can be longer than what it hides, and every field has a longest length. */
function safe(text: string, most: number, own: string[]): string {
  return mask(text, own).slice(0, most);
}

/** Name and value are masked together, so that `token: abc` is seen as the pair it is. */
function safeDetails(
  values: Record<string, string> | undefined,
  own: string[],
): Record<string, string> | undefined {
  if (!values) return undefined;
  const pairs = Object.entries(values).map(([name, value]) => {
    const pair = mask(`${name}: ${value}`, own);
    return [
      name,
      pair.startsWith(`${name}: `) ? pair.slice(name.length + 2, name.length + 2 + SHORT) : HIDDEN,
    ];
  });
  return Object.fromEntries(pairs);
}

function safeAround(around: Target["around"], own: string[]): Target["around"] {
  if (!around) return undefined;
  const { heading, landmark, label, neighbours } = around;
  return {
    ...(heading === undefined ? {} : { heading: safe(heading, SHORT, own) }),
    ...(landmark === undefined ? {} : { landmark: safe(landmark, SHORT, own) }),
    ...(label === undefined ? {} : { label: safe(label, SHORT, own) }),
    ...(neighbours === undefined ? {} : { neighbours: neighbours.map((one) => safe(one, SHORT, own)) }),
  };
}

export function safeTarget(target: Target, own: string[]): Target {
  const { kind, role, name, box, selector, state, testId } = target;
  const around = safeAround(target.around, own);
  const attributes = safeDetails(target.attributes, own);
  const styles = safeDetails(target.styles, own);
  return {
    kind,
    role: safe(role, SHORT, own),
    name: safe(name, SHORT, own),
    box,
    state: state.map((one) => safe(one, SHORT, own)),
    ...(selector === undefined ? {} : { selector: safe(selector, SHORT, own) }),
    ...(testId === undefined ? {} : { testId: safe(testId, SHORT, own) }),
    ...(around ? { around } : {}),
    ...(attributes ? { attributes } : {}),
    ...(styles ? { styles } : {}),
  };
}

export const safeMark = (mark: Mark, own: string[]): Mark => ({
  ...mark,
  target: safeTarget(mark.target, own),
});

/**
 * A key or a card number that the person typed or said is hidden like one a page showed: the words go to the
 * AI, the disk and the tracker. Everything else they said stays as they said it.
 */
export const safeSaid = (text: string, own: string[]) => safe(text, 8000, own);

export const safeWords = (words: Words, own: string[]): Words => ({
  ...words,
  text: safeSaid(words.text, own),
});

export function safePlace(place: Place, own: string[]): Place {
  return {
    origin: place.origin,
    address: safe(place.address, 1000, own),
    title: safe(place.title, SHORT, own),
  };
}

export function safeStep(step: Step, own: string[]): Step {
  const target = step.target && {
    role: safe(step.target.role, 100, own),
    name: safe(step.target.name, SHORT, own),
  };
  return { at: step.at, kind: step.kind, place: safePlace(step.place, own), ...(target ? { target } : {}) };
}

export function safeTrouble(trouble: Trouble, own: string[]): Trouble {
  const { address, ...rest } = trouble;
  return {
    ...rest,
    message: safe(trouble.message, 2000, own),
    ...(address === undefined ? {} : { address: safe(address, 1000, own) }),
  };
}
