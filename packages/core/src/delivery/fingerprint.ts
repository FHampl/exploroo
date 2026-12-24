/** Fingerprints everything a person sees before approving, so a changed draft needs a new approval. */
import type { Draft } from "@exploroo/protocol";
import { isRecord } from "../policy/same-json.js";

export type Fingerprint = (text: string) => string;

/** `preview` binds the layout and the mapping, `problem` binds the earlier attempt the person was told about. */
export type DraftParts = Pick<Draft, "text" | "words" | "place" | "trouble" | "pictures" | "destination"> &
  Partial<Pick<Draft, "preview" | "problem">>;

/** The same text for the same content, in whatever order the keys arrived. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (!isRecord(value)) return JSON.stringify(value) ?? "null";
  const pairs = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`);
  return `{${pairs.join(",")}}`;
}

export function fingerprintDraft(parts: DraftParts, fingerprint: Fingerprint): string {
  const { text, words, place, trouble, preview, problem } = parts;
  const pictures = parts.pictures.map(({ id, width, height }) => ({ id, width, height }));
  const covered = { text, words, place, trouble, pictures, destination: parts.destination.id };
  return fingerprint(stable({ ...covered, preview, problem }));
}

export function sealDraft(draft: Draft, fingerprint: Fingerprint): Draft {
  return { ...draft, fingerprint: fingerprintDraft(draft, fingerprint) };
}
