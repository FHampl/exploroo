/** A field of a tracker as text to edit, and back: plain text, or data for a field that holds more than text. */
import type { FieldMapping } from "@exploroo/protocol";
import { withoutHidden } from "../safe.js";

const OURS = {
  "{kind}": ["bug", "improvement", "question"],
  "{priority}": ["low", "normal", "high", "urgent"],
} as const;

export const shownText = (mapping: FieldMapping): string =>
  withoutHidden("text" in mapping ? mapping.text : JSON.stringify(mapping.value, null, 2));

/** Our words that the tracker may call something else. */
export function renamedBy(mapping: FieldMapping): string[] {
  const text = shownText(mapping);
  return Object.entries(OURS).flatMap(([part, words]) => (text.includes(part) ? [...words] : []));
}

/** Only a group or a list counts as data. A plain 3 or true stays text, and the hub fits it to the field. */
function dataIn(text: string): object | undefined {
  if (!/^[[{]/.test(text)) return undefined;
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === "object" && data !== null ? data : undefined;
  } catch {
    // Such as `{title}`, which is no data.
    return undefined;
  }
}

function translations(before: FieldMapping, renamed: (ours: string) => string): Record<string, string> {
  const own = renamedBy(before).flatMap((ours) => {
    const theirs = renamed(ours);
    return theirs && theirs !== ours ? [[ours, theirs]] : [];
  });
  return Object.fromEntries(own);
}

/** What was typed, as a mapping. A value that did not change keeps the words for it. */
export function mappingFrom(
  text: string,
  before?: FieldMapping,
  renamed: (ours: string) => string = () => "",
): FieldMapping {
  const translate = before ? translations(before, renamed) : {};
  const named = Object.keys(translate).length > 0 ? { translate } : {};
  if (before && text === shownText(before).trim()) {
    const { translate: _old, ...rest } = before;
    return { ...rest, ...named };
  }
  const data = dataIn(text);
  return data
    ? { value: data as Extract<FieldMapping, { value: unknown }>["value"], ...named }
    : { text, ...named };
}
