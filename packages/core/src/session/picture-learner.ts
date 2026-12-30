/** Finds out how a tracker takes pictures, and asks the person before that is ever used (SPD-3.f). */
import type { ConnectorSettings, SettingChange } from "@exploroo/protocol";
import { type PictureTools, proposePictures } from "../delivery/picture-tools.js";
import type { Result } from "../ports.js";
import type { LearnerParts } from "./change-learner.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const LOOK_WITHIN_MS = 90_000;

interface Place {
  id: string;
  label: string;
  connector: ConnectorSettings;
}

export class PictureLearner {
  readonly #shared: Shared;
  readonly #parts: LearnerParts;
  /** The card that asks the person, by destination. */
  readonly #cards = new Map<string, string>();

  constructor(shared: Shared, parts: LearnerParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  /** `asked` once a card is open. `cannot`, with the reason, when the tracker has no way. */
  async learn({ id, label, connector }: Place): Promise<Result<{ cannot?: string }>> {
    if (this.#parts.asks.get(this.#cards.get(id) ?? "")) return { ok: true, value: {} };
    const found = await this.#look(id, connector);
    if (!found.ok) return { ok: false, problem: SAYS.upload.notLooked(label) };
    if (!found.value) return { ok: true, value: { cannot: SAYS.upload.noTool(label) } };
    const pictures = proposePictures(connector, found.value);
    if (!pictures.ok) return { ok: true, value: { cannot: SAYS.upload.unfitTool(label, pictures.problem) } };
    const value = pictures.value as unknown as SettingChange["value"];
    const { start, finish } = pictures.value;
    const asked = this.#parts.changes().ask([{ path: ["destinations", id, "pictures"], value }], {
      title: SAYS.upload.askTitle(label),
      why: SAYS.upload.askWhy(start.tool, finish.tool),
    });
    if (!asked.ok) return asked;
    this.#cards.set(id, asked.value);
    return { ok: true, value: {} };
  }

  async #look(id: string, connector: ConnectorSettings): Promise<Result<PictureTools | undefined>> {
    const { guard, ports } = this.#shared;
    const { serverName: name = "", folder } = connector;
    const from = { name, ...(folder ? { folder } : {}) };
    const stop = new AbortController();
    const late: Result<undefined> = { ok: false, problem: "" };
    const look = () =>
      connector.heldBy === "agent"
        ? ports.connectors.pictureTools(from, stop.signal)
        : ports.couriers.pictureTools(id, connector);
    const found = await guard.within("pictures.look", LOOK_WITHIN_MS, look, late);
    if (found === late) stop.abort();
    return found;
  }
}
