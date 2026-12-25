/** What a field of a connector gets: a text with placeholders, or a value with such texts inside. */
import type { FieldMapping } from "@exploroo/protocol";
import { isRecord } from "../policy/same-json.js";

function textsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsIn);
  return isRecord(value) ? Object.values(value).flatMap(textsIn) : [];
}

export const textsOf = (mapping: FieldMapping): string[] =>
  "text" in mapping ? [mapping.text] : textsIn(mapping.value);

/** The same value with every text in it replaced. */
export function withTexts(value: unknown, replace: (text: string) => unknown): unknown {
  if (typeof value === "string") return replace(value);
  if (Array.isArray(value)) return value.map((item) => withTexts(item, replace));
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, withTexts(item, replace)]));
}
