/** Turns a connector that was read into words for the person, and into the settings change that uses it. */
import type {
  DestinationSettings,
  Json,
  SettingChange,
  TrackerAsk,
  TrackerProposal,
} from "@exploroo/protocol";
import { WORDS } from "../words.js";
import { idFrom } from "./connector.js";
import { shownText } from "./mapping.js";

const { tracker: say } = WORDS.settings;

type Mapping = TrackerProposal["fields"][string];
type Known = { id: string; label: string };

/** Connectors of the account carry the name of the service in front. */
export const shownName = (name: string) => name.replace(/^claude\.ai /, "");

export const folderName = (folder: string) => folder.split(/[/\\]/).findLast(Boolean) ?? folder;

/** Picking the same one again repairs it. Another one with that name gets a number. */
function freeId(name: string, known: readonly Known[]): string {
  const base = idFrom(name) || "tracker";
  const isFree = (id: string) => !known.some((one) => one.id === id && one.label !== name);
  for (let count = 1; ; count++) {
    const id = count === 1 ? base : `${base}-${count}`;
    if (isFree(id)) return id;
  }
}

/** "the title", or "bug, improvement as feature": what the field gets, without the marks of a template. */
export function describeMapping(mapping: Mapping): string {
  const { translate = {} } = mapping;
  const text = shownText(mapping);
  const renamed = Object.entries(translate).map(([ours, theirs]) => say.as(ours, theirs));
  const parts = Object.entries(say.parts).flatMap(([part, words]) => (text.includes(part) ? [words] : []));
  const what = parts.join(", ") || `“${text}”`;
  return renamed.length > 0 ? `${what}: ${renamed.join(", ")}` : what;
}

type Fields = TrackerProposal["fields"];

/** What was chosen from the tracker's own list by its place, or typed. Undefined while it is empty. */
function answerTo({ options }: TrackerAsk, typed = ""): { label: string; value: Json } | undefined {
  const text = typed.trim();
  if (options.length > 0) return text ? options[Number(text)] : undefined;
  return text ? { label: text, value: text } : undefined;
}

/** A field inside a group joins what the group holds already. */
function withAnswer(
  fields: Fields,
  ask: TrackerAsk,
  { label, value }: { label: string; value: Json },
): Fields {
  const { field, group, name } = ask;
  const says = { [field]: `${name}: ${label}`.slice(0, 500) };
  if (group === undefined)
    return { ...fields, [field]: typeof value === "string" ? { text: value } : { value, says } };
  const before = fields[group];
  const held = before && "value" in before ? before : undefined;
  const inside = typeof held?.value === "object" && !Array.isArray(held.value) ? held.value : {};
  return {
    ...fields,
    [group]: { ...held, value: { ...inside, [field]: value }, says: { ...held?.says, ...says } },
  };
}

/** The tracker, and that issues go there from now on. Undefined while a value that it needs is missing. */
export function pickedChange(
  { from, tool, fields: read, asks, learned }: TrackerProposal,
  typed: Readonly<Record<string, string>>,
  known: readonly Known[],
): { id: string; fields: Fields; changes: SettingChange[] } | undefined {
  let fields = read;
  for (const ask of [...asks, ...learned.flatMap(({ other }) => other ?? [])]) {
    const answer = answerTo(ask, typed[ask.field]);
    if (!answer && ask.required) return undefined;
    if (answer) fields = withAnswer(fields, ask, answer);
  }
  const label = shownName(from.name);
  const connector: DestinationSettings = {
    kind: "connector",
    label,
    heldBy: "agent",
    serverName: from.name,
    ...(from.folder ? { folder: from.folder } : {}),
    tool,
    fields,
    approval: true,
  };
  const id = freeId(label, known);
  const value = connector as unknown as SettingChange["value"];
  return {
    id,
    fields,
    changes: [
      { path: ["destinations", id], value },
      { path: ["destination"], value: id },
    ],
  };
}
