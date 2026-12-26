/** Finds out how a tracker changes an issue, and asks the person before that is ever used (ISS-7.d). */
import type { ConnectorSettings, SettingChange } from "@exploroo/protocol";
import { proposeChanges, type ToolShape } from "../delivery/change-tool.js";
import type { Result } from "../ports.js";
import type { Asks } from "./asks.js";
import { whoseIs } from "./sent-as.js";
import type { Changes } from "./settings-changes.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const LOOK_WITHIN_MS = 90_000;
const DONE = { ok: true, value: undefined } as const;

interface Place {
  id: string;
  label: string;
  connector: ConnectorSettings;
}

export interface LearnerParts {
  asks: Pick<Asks, "get">;
  changes(): Pick<Changes, "ask">;
}

const keyOf = (connector: ConnectorSettings) => `${whoseIs(connector)} ${connector.tool}`;

export class ChangeLearner {
  readonly #shared: Shared;
  readonly #parts: LearnerParts;
  /** Trackers that have no way to change an issue, with the reason. */
  readonly #cannot = new Map<string, string>();
  /** The card that asks the person, by destination. */
  readonly #cards = new Map<string, string>();

  constructor(shared: Shared, parts: LearnerParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  cannot(connector: ConnectorSettings): string | undefined {
    return this.#cannot.get(keyOf(connector));
  }

  async learn(place: Place): Promise<Result<undefined>> {
    const { id, label, connector } = place;
    // The person has not answered yet.
    if (this.#parts.asks.get(this.#cards.get(id) ?? "")) return DONE;
    const found = await this.#look(id, connector);
    if (!found.ok) return { ok: false, problem: SAYS.change.notLooked(label) };
    const changes = found.value && proposeChanges(connector, found.value);
    if (!changes?.ok) {
      const why = changes ? SAYS.change.unfitTool(label, changes.problem) : SAYS.change.noTool(label);
      this.#cannot.set(keyOf(connector), why);
      return DONE;
    }
    const value = changes.value as unknown as SettingChange["value"];
    const asked = this.#parts.changes().ask([{ path: ["destinations", id, "changes"], value }], {
      title: SAYS.change.askTitle(label),
      why: SAYS.change.askWhy(changes.value.tool),
    });
    if (!asked.ok) return asked;
    this.#cards.set(id, asked.value);
    return DONE;
  }

  async #look(id: string, connector: ConnectorSettings): Promise<Result<ToolShape | undefined>> {
    const { guard, ports } = this.#shared;
    const { serverName: name = "", folder, tool } = connector;
    const from = { name, ...(folder ? { folder } : {}) };
    const stop = new AbortController();
    const late: Result<undefined> = { ok: false, problem: "" };
    const look = () =>
      connector.heldBy === "agent"
        ? ports.connectors.changeTool(from, tool, stop.signal)
        : ports.couriers.changeTool(id, connector);
    const found = await guard.within("change.look", LOOK_WITHIN_MS, look, late);
    if (found === late) stop.abort();
    return found;
  }
}
