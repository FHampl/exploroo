/** Turns what the AI found out about a person's habits into fields. What does not fit the tool is left out. */
import type { ConnectorSettings, FieldMapping, Learned, TrackerAsk } from "@exploroo/protocol";
import { entry } from "../policy/same-json.js";
import type { Habit, Habits, Said } from "../session/ports.js";
import { joinKinds } from "./by-kind.js";
import { textsOf } from "./mapping.js";
import { type Chosen, groupFor, placeValue, sentAs } from "./place-value.js";
import { fieldsOf, optionsOf } from "./tool-schema.js";
import { PLACEHOLDERS, placeholdersIn, unknownPlaceholder } from "./values.js";

type Fields = ConnectorSettings["fields"];

export interface Filled {
  fields: Fields;
  asks: TrackerAsk[];
  learned: Learned[];
}

const KNOWN = [...PLACEHOLDERS, "body"];
/** Stands for the words of a kind until it is clear whether the field takes the words or the value. */
const WORDS = "{words}";
const MOST = 40;

const placeholders = (mapping: FieldMapping | undefined) =>
  mapping ? textsOf(mapping).flatMap(placeholdersIn) : [];

/** A habit may add to what an issue fills by itself, such as a prefix. It never takes the issue's own words out. */
function keepsIssue(before: FieldMapping | undefined, after: FieldMapping): boolean {
  const now = placeholders(after);
  return (
    placeholders(before).every((name) => name === "kind" || now.includes(name)) &&
    unknownPlaceholder(textsOf(after).join("\n"), KNOWN) === undefined
  );
}

/** A field with a fixed list takes nothing else, and a refusal would come only with the first issue. */
function isOffered(name: string, mapping: FieldMapping, inputSchema: unknown): boolean {
  const options = optionsOf(entry(fieldsOf(inputSchema).properties, name), inputSchema).map(String);
  if (options.length === 0 || !("text" in mapping)) return true;
  const { text, translate = {} } = mapping;
  if (text === "{kind}") return Object.values(translate).every((word) => options.includes(word));
  return placeholdersIn(text).length > 0 || options.includes(text);
}

interface Placed {
  at: string;
  mapping: FieldMapping;
  says: string;
}

/** One group has one set of words for the kinds, so two fields in it that both follow the kind must agree. */
function withWords(mapping: FieldMapping, words: Record<string, string>): FieldMapping | undefined {
  const before = mapping.translate ?? {};
  if (Object.entries(words).some(([ours, theirs]) => (before[ours] ?? theirs) !== theirs)) return undefined;
  const translate = { ...before, ...words };
  return Object.keys(translate).length > 0 ? { ...mapping, translate } : mapping;
}

interface Made {
  chosen: Chosen;
  /** The tracker's word and value for each kind. Empty when every kind has the same. */
  words: Record<string, string>;
  values: Record<string, string>;
}

function chosenFrom({ field, name, value }: Habit): Made | undefined {
  const want = { field, name };
  if ("words" in value)
    return { chosen: { want, value: value.value, label: value.words }, words: {}, values: {} };
  const byKind = value as Exclude<Habit["value"], Said>;
  const { bug, improvement, question } = byKind;
  const values = joinKinds({ bug: bug.value, improvement: improvement.value, question: question.value });
  if (!values) return undefined;
  const words = { bug: bug.words, improvement: improvement.words, question: question.words };
  const isSame = Object.keys(values.translate).length === 0;
  const says = isSame
    ? bug.words
    : Object.entries(words)
        .map(([ours, theirs]) => `${ours} as ${theirs}`)
        .join(", ");
  const chosen: Chosen = { want, value: values.value, label: isSame ? bug.words : WORDS, says };
  return { chosen, words, values: values.translate };
}

function place(fields: Fields, habit: Habit, inputSchema: unknown): Placed | undefined {
  const made = chosenFrom(habit);
  const placed = made && placeValue(fields, made.chosen, inputSchema);
  const [at, plain] = Object.entries(placed ?? {})[0] ?? [];
  if (!made || !at || !plain) return undefined;
  const isWords = "text" in plain && plain.text === WORDS;
  const mapping = withWords(isWords ? { text: "{kind}" } : plain, isWords ? made.words : made.values);
  if (!mapping || !keepsIssue(entry(fields, at), mapping) || !isOffered(at, mapping, inputSchema))
    return undefined;
  return { at, mapping, says: made.chosen.says ?? made.chosen.label };
}

/**
 * The tracker's own list, each with the value in the form that the field takes. With a list, it is asked for before
 * the first issue. Without one the AI may be wrong, and the tracker says so itself when it wants it.
 */
function askFor(open: Habits["open"][number], inputSchema: unknown): TrackerAsk | undefined {
  const { field, name, help } = open;
  const inside = groupFor(inputSchema);
  let at = field;
  const options = open.options.flatMap(({ value, words: label }) => {
    const [[to, mapping] = []] = Object.entries(
      placeValue({}, { want: open, value, label }, inputSchema) ?? {},
    );
    if (!to || !mapping) return [];
    if (to === inside) return [{ label, value }];
    at = to;
    return [{ label, value: "text" in mapping ? mapping.text : mapping.value }];
  });
  const isNamed = Object.hasOwn(fieldsOf(inputSchema).properties, at) && at !== inside;
  if (!isNamed && inside === undefined) return undefined;
  return {
    field: at,
    name,
    help,
    options,
    required: options.length > 0,
    ...(isNamed ? {} : { group: inside }),
  };
}

export function withHabits(
  { fields: given, asks: before }: Pick<Filled, "fields" | "asks">,
  { known, open }: Habits,
  inputSchema: unknown,
): Filled {
  let fields = given;
  const learned: Learned[] = [];
  for (const habit of known.slice(0, MOST)) {
    const placed = place(fields, habit, inputSchema);
    if (!placed) continue;
    const { at, mapping, says } = placed;
    fields = { ...fields, [at]: mapping };
    const { name, field, from, options = [] } = habit;
    const other = options.length > 1 ? askFor({ name, field, options, help: "" }, inputSchema) : undefined;
    learned.push({
      at,
      name,
      says: says.slice(0, 500),
      from,
      ...(other ? { other: { ...other, required: false } } : {}),
    });
  }
  const isFilled = (want: { field: string; name: string }) => {
    const inside = fields[groupFor(inputSchema) ?? ""];
    const says = inside && "value" in inside ? (inside.says ?? {}) : {};
    return sentAs(fields, want) !== undefined || Object.hasOwn(says, want.field);
  };
  const found = open.slice(0, MOST).flatMap((one) => askFor(one, inputSchema) ?? []);
  const asks = before
    .filter((ask) => !isFilled(ask))
    .map((ask) => {
      const more = found.find(({ field, group }) => field === ask.field && group === undefined);
      return more ? { ...ask, name: more.name, help: more.help || ask.help, options: more.options } : ask;
    });
  const others = found.filter((ask) => !isFilled(ask) && !asks.some(({ field }) => field === ask.field));
  return { fields, asks: [...asks, ...others].slice(0, MOST), learned };
}
