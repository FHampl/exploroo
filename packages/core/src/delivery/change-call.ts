/** Fills the one call that changes a logged issue: which issue, and only what is different now. */
import type { ConnectorSettings, Draft, DraftText } from "@exploroo/protocol";
import { visibleOnlyIn } from "../context/text.js";
import { entry, isRecord, sameJson } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import { checkFields } from "./check-fields.js";
import { type FillOptions, fillFields } from "./fill-fields.js";
import { textsOf } from "./mapping.js";
import { shownWhole } from "./prepare.js";
import { placeholdersIn } from "./values.js";

/** Nothing that was changed has a place there. */
export const NO_FIELD = "It has no field for what you changed.";

export type TextPart = keyof DraftText;

export interface MadeChange {
  fields: Record<string, unknown>;
  preview: string;
  /** What the issue says once this has arrived. */
  text: DraftText;
  /** Parts that the tracker has no field for. */
  stays: TextPart[];
}

type Fields = Record<string, unknown>;

/** The connector as it changes issues. Undefined while the person has not said yes to that. */
export function forChanges(connector: ConnectorSettings): ConnectorSettings | undefined {
  const { changes, ...rest } = connector;
  return changes && { ...rest, tool: changes.tool, fields: changes.fields };
}

/** A field that is empty now is sent as such. Left out, the tracker would keep what it has. */
function different(befores: unknown[], now: unknown): unknown {
  if (!isRecord(now) || !befores.every(isRecord)) return now ?? "";
  const names = [...new Set([...befores, now].flatMap((one) => Object.keys(one as Fields)))];
  const changed = names.filter((name) => befores.some((was) => !sameJson((was as Fields)[name], now[name])));
  return Object.fromEntries(changed.map((name) => [name, now[name] ?? ""]));
}

function onlyChanged(befores: Fields[], now: Fields, isFixed: (name: string) => boolean): Fields {
  const names = [...new Set([...befores, now].flatMap(Object.keys))];
  return Object.fromEntries(
    names.flatMap((name) => {
      if (isFixed(name)) return [[name, now[name]]];
      const after = entry(now, name);
      const were = befores.map((was) => entry(was, name));
      return were.every((was) => sameJson(was, after)) ? [] : [[name, different(were, after)]];
    }),
  );
}

export interface Changes {
  connector: ConnectorSettings;
  issue: string | number;
  /** Texts of earlier changes without a clear answer. One of them may be there instead of the draft's own. */
  maybe?: readonly DraftText[];
}

export function changeCall(
  before: Draft,
  wanted: DraftText,
  { connector, issue, maybe = [] }: Changes,
  options: FillOptions = {},
): Result<MadeChange> {
  const how = forChanges(connector);
  if (!how || !connector.changes) return { ok: false, problem: "How it changes an issue is not set up." };
  const fill = (text: DraftText) => fillFields({ ...before, text }, how, options);
  const texts = [before.text, ...maybe];
  const parts = (Object.keys(wanted) as TextPart[]).filter((part) =>
    texts.some((text) => !sameJson(wanted[part], text[part])),
  );
  const stays = parts.filter((part) => {
    const other = texts.find((text) => !sameJson(wanted[part], text[part])) ?? wanted;
    const [was, now] = [other, wanted].map((text) => fill({ ...before.text, [part]: text[part] }));
    return was?.ok && now?.ok && sameJson(was.value, now.value);
  });
  const kept = Object.fromEntries(stays.map((part) => [part, before.text[part]]));
  const text = { ...wanted, ...kept } as DraftText;
  if (stays.length === parts.length) return { ok: false, problem: NO_FIELD };
  const now = fill(text);
  if (!now.ok) return now;
  const befores = texts.map(fill).flatMap((was) => (was.ok ? [was.value] : []));
  const isFixed = (name: string) => {
    const mapping = entry(how.fields, name);
    return mapping !== undefined && !textsOf(mapping).some((one) => placeholdersIn(one).length > 0);
  };
  const fields = { [connector.changes.issue]: issue, ...onlyChanged(befores, now.value, isFixed) };
  const checked = checkFields(visibleOnlyIn(fields), options.inputSchema);
  if (!checked.ok) return checked;
  const preview = shownWhole(`${how.tool}\n${JSON.stringify(checked.value, null, 2)}`, options.fingerprint);
  return preview.ok
    ? { ok: true, value: { fields: checked.value, preview: preview.value, text, stays } }
    : preview;
}
