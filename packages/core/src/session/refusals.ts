/** What to do when a tracker did not take an issue: says what it wants, and keeps what the person chooses for it (ISS-6). */
import type { ConnectorSettings, Decision, Draft, SettingChange, Want } from "@exploroo/protocol";
import { type Chosen, isFilledByIssue, placeValue } from "../delivery/place-value.js";
import { readRefusal } from "../delivery/read-refusal.js";
import { entry } from "../policy/same-json.js";
import type { CallOutcome, Result } from "../ports.js";
import type { Drafts } from "./drafts.js";
import type { Dresser } from "./dresser.js";
import type { Changes } from "./settings-changes.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

type Choice = Extract<Decision, { action: "fill" }>["values"][number];
type Refused = Extract<CallOutcome, { status: "refused" }>;

const LOOK_WITHIN_MS = 90_000;
const MOST_ANSWER = 4000;
const NUMBER = /^-?\d{1,15}(\.\d{1,10})?$/;

export interface RefusalParts {
  dresser: Pick<Dresser, "schemaOf">;
  drafts(): Pick<Drafts, "filled">;
  changes(): Pick<Changes, "byPerson">;
}

/** From the list of the tracker by its place, or what the person typed. */
function chosenFor(want: Want, { option, text = "" }: Choice): Chosen | undefined {
  const picked = option === undefined ? undefined : want.options[option];
  const typed = text.trim();
  if (!picked && !typed) return undefined;
  const plain = want.takes === "number" && NUMBER.test(typed) ? Number(typed) : typed;
  const value = picked ? picked.value : plain;
  return { want, value: want.takes === "list" ? [value] : value, label: picked?.label ?? typed };
}

export class Refusals {
  readonly #shared: Shared;
  readonly #parts: RefusalParts;
  /** The fields of a tool that only the AI can see, by destination. Looked at once. */
  readonly #looks = new Map<string, Promise<unknown>>();

  constructor(shared: Shared, parts: RefusalParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  /** The tracker's answer in words, with the fields it wants. */
  explain({ destination: { id, label } }: Draft, { problem, answer }: Refused): Partial<Draft> {
    if (answer === undefined) return { problem };
    const { says, wants } = readRefusal(answer);
    const connector = this.#connector(id);
    const fields = connector?.fields ?? {};
    const own = wants.map((want) => ({
      ...want,
      canFill: connector !== undefined && !isFilledByIssue(fields, want.field),
    }));
    this.#shared.log.note("delivery.refused", { wants: wants.length, isRead: says !== "" });
    // A look takes seconds, so it begins while the person still chooses.
    if (connector && own.some(({ field, canFill }) => canFill && !entry(fields, field)))
      void this.#schemaOf(id, connector);
    return {
      problem: says ? SAYS.delivery.refusedBy(label, says) : SAYS.delivery.refusedUnread(label),
      refusal: { wants: own, answer: answer.slice(0, MOST_ANSWER) },
    };
  }

  /** The values go into the settings of the tracker, so the next issue has them too. Nothing is sent. */
  async fill(draft: Draft, choices: readonly Choice[]): Promise<Result<undefined>> {
    const { id, label } = draft.destination;
    const connector = this.#connector(id);
    const chosen = choices.flatMap((choice) => {
      const want = draft.refusal?.wants.find(({ field, canFill }) => canFill && field === choice.field);
      return (want && chosenFor(want, choice)) ?? [];
    });
    if (!connector || chosen.length === 0) return { ok: false, problem: SAYS.draft.nothingChosen };
    const isKnown = chosen.every(({ want }) => entry(connector.fields, want.field));
    const schema = isKnown ? undefined : await this.#schemaOf(id, connector);
    let fields = connector.fields;
    const names = new Set<string>();
    for (const one of chosen) {
      const placed = placeValue(fields, one, schema);
      if (!placed) return { ok: false, problem: SAYS.draft.noPlace(label, one.want.name) };
      fields = { ...fields, ...placed };
      for (const name of Object.keys(placed)) names.add(name);
    }
    const changes = [...names].map((name): SettingChange => {
      const value = fields[name] as unknown as SettingChange["value"];
      return { path: ["destinations", id, "fields", name], value };
    });
    const what = SAYS.draft.filledWhat(
      label,
      chosen.map(({ want, label: value }) => `${want.name} is ${value}`),
    );
    const kept = await this.#parts.changes().byPerson(changes, { said: SAYS.draft.filled(what), what });
    if (!kept.ok) return kept;
    await this.#parts.drafts().filled(id, new Map(chosen.map((one) => [one.want.field, one.label])));
    return { ok: true, value: undefined };
  }

  #connector(id: string): ConnectorSettings | undefined {
    const destination = entry(this.#shared.settings().destinations, id);
    return destination?.kind === "connector" ? destination : undefined;
  }

  /** From the connector itself, or from the AI that holds it. Undefined when neither can say it now. */
  #schemaOf(id: string, connector: ConnectorSettings): Promise<unknown> {
    if (connector.heldBy !== "agent") return this.#parts.dresser.schemaOf(id, connector);
    const { serverName: name, folder, tool } = connector;
    if (name === undefined) return Promise.resolve(undefined);
    const key = JSON.stringify([name, folder, tool]);
    const known = this.#looks.get(key);
    if (known) return known;
    const look = this.#look({ name, ...(folder ? { folder } : {}) }, tool).then((schema) => {
      if (schema === undefined) this.#looks.delete(key);
      return schema;
    });
    this.#looks.set(key, look);
    return look;
  }

  async #look(from: { name: string; folder?: string }, tool: string): Promise<unknown> {
    const { guard, ports } = this.#shared;
    const stop = new AbortController();
    const look = () => ports.connectors.issueTool(from, stop.signal);
    const found = await guard.within("refusal.look", LOOK_WITHIN_MS, look, undefined);
    if (!found) stop.abort();
    return found?.ok && found.value.tool === tool ? found.value.inputSchema : undefined;
  }
}
