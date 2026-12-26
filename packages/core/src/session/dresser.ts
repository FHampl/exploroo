/** Puts on a draft what depends on the settings: where it goes, what stays behind, the exact text, and if it is the first there. */
import type { ConnectorSettings, DestinationSettings, Draft, Settings } from "@exploroo/protocol";
import { visibleOnlyIn } from "../context/text.js";
import type { FillOptions } from "../delivery/fill-fields.js";
import { type Prepared, prepareDelivery } from "../delivery/prepare.js";
import { staysBehind } from "../delivery/stays-behind.js";
import { entry } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import type { Undressed } from "./draft-parts.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const SCHEMA_WITHIN_MS = 8000;
/** A connector that did not answer is not asked again for every draft. */
const ASK_AGAIN_AFTER_MS = 30_000;
const MEMORY_WITHIN_MS = 3000;

interface KnownSchema {
  schema: unknown;
  isKnown: boolean;
  at: number;
}

type Options = FillOptions;

export class Dresser {
  readonly #shared: Shared;
  readonly #schemas = new Map<string, KnownSchema>();
  /** Destinations an issue went to, by key. Asked once, then remembered. */
  readonly #delivered = new Map<string, boolean>();

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  /** Also takes a whole draft. What it wore before is taken off first. */
  async dress(worn: Undressed & Partial<Pick<Draft, "preview" | "firstHere">>): Promise<Draft> {
    const { preview: _preview, firstHere: _firstHere, ...unclean } = worn;
    // Whoever wrote it, the AI or the person: what the draft holds is what a person can see.
    const bare = { ...unclean, text: visibleOnlyIn(unclean.text) };
    const settings = this.#shared.settings();
    const id = settings.destination;
    const destination = entry(settings.destinations, id);
    const label = destination?.label ?? id;
    const draft: Draft = { ...bare, destination: { id, label }, staysBehind: [], fingerprint: "" };
    if (!destination) return { ...draft, staysBehind: [SAYS.draft.noDestination] };
    const options = await this.optionsFor(settings, id, destination);
    const prepared = prepareDelivery(draft, destination, options);
    const behind = staysBehind(draft, destination, options);
    const isFirst = !(await this.#wasNoted(this.#keyOf(id, destination)));
    const first = isFirst ? { firstHere: true } : {};
    if (prepared.ok) return { ...draft, ...first, staysBehind: behind, preview: prepared.value.preview };
    // A mapping that lacks a required field is named before the approval, not after it (ISS-1.b).
    return {
      ...draft,
      ...first,
      staysBehind: [SAYS.draft.cannotGo(prepared.problem, prepared.fix), ...behind],
    };
  }

  /** For the desk, right before a delivery: the same work again, with the settings as they are then. */
  async prepare(draft: Draft): Promise<Result<Prepared>> {
    const settings = this.#shared.settings();
    const destination = entry(settings.destinations, draft.destination.id);
    if (!destination) return { ok: false, problem: SAYS.draft.noDestination };
    const options = await this.optionsFor(settings, draft.destination.id, destination);
    return prepareDelivery(draft, destination, options);
  }

  /** An issue arrived there. The next draft no longer opens its exact text by itself. */
  async noteDelivered(destinationId: string): Promise<void> {
    const destination = entry(this.#shared.settings().destinations, destinationId);
    if (destination) await this.#note(this.#keyOf(destinationId, destination));
  }

  /** The same for changes: `connector` is the destination as it changes issues. */
  wasChangedAt(id: string, connector: ConnectorSettings): Promise<boolean> {
    return this.#wasNoted(`changes-${this.#keyOf(id, connector)}`);
  }

  noteChanged(id: string, connector: ConnectorSettings): Promise<void> {
    return this.#note(`changes-${this.#keyOf(id, connector)}`);
  }

  async #note(key: string): Promise<void> {
    if (this.#delivered.get(key) === true) return;
    this.#delivered.set(key, true);
    const { guard, ports } = this.#shared;
    await guard.within("delivered.note", MEMORY_WITHIN_MS, () => ports.noteDelivered(key), undefined);
  }

  /** What filling the fields needs beside the draft. */
  async optionsFor(settings: Settings, id: string, destination: DestinationSettings): Promise<Options> {
    const { fingerprint } = this.#shared.ports;
    const layout: Options = { template: settings.issue.template, words: settings.issue.words, fingerprint };
    if (destination.kind === "plugin")
      return { ...layout, plugin: entry(settings.plugins, destination.plugin) };
    if (destination.kind !== "connector") return layout;
    return { ...layout, inputSchema: await this.schemaOf(id, destination) };
  }

  /** What the connector says about the fields of its tool. Asked once. */
  async schemaOf(id: string, destination: ConnectorSettings): Promise<unknown> {
    const { guard, ports } = this.#shared;
    const key = `${id} ${JSON.stringify(destination)}`;
    const known = this.#schemas.get(key);
    const now = ports.clock.now();
    if (known && (known.isKnown || now - known.at < ASK_AGAIN_AFTER_MS)) return known.schema;
    const ask = () => ports.couriers.toolSchema(id, destination);
    const found = await guard.within("destination.schema", SCHEMA_WITHIN_MS, ask, undefined);
    const schema = found?.ok ? found.value : undefined;
    this.#schemas.set(key, { schema, isKnown: found?.ok === true, at: now });
    return schema;
  }

  /**
   * The label and the approval switch may change. Another tool, server or mapping makes it a new destination,
   * and so does other code of a plug-in.
   */
  #keyOf(id: string, destination: DestinationSettings): string {
    const { label: _label, approval: _approval, ...own } = destination;
    // How it changes issues says nothing of how it makes them.
    const { changes: _changes, ...rest } = { changes: undefined, ...own };
    const { plugins } = this.#shared.settings();
    const code = destination.kind === "plugin" ? entry(plugins, destination.plugin)?.fingerprint : undefined;
    return `${id}:${this.#shared.ports.fingerprint(JSON.stringify(code === undefined ? rest : { ...rest, code }))}`;
  }

  async #wasNoted(key: string): Promise<boolean> {
    const known = this.#delivered.get(key);
    if (known !== undefined) return known;
    const { guard, ports } = this.#shared;
    const before = await guard.within(
      "delivered.before",
      MEMORY_WITHIN_MS,
      () => ports.deliveredBefore(key),
      false,
    );
    if (!this.#delivered.has(key)) this.#delivered.set(key, before);
    return this.#delivered.get(key) ?? before;
  }
}
