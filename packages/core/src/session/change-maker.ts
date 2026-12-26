/** Makes the one call, or the one file text, that changes a logged issue. Sends nothing. */
import type { ConnectorSettings, DestinationSettings, Draft, DraftText } from "@exploroo/protocol";
import { changeCall, forChanges, type MadeChange, NO_FIELD } from "../delivery/change-call.js";
import { issueFor } from "../delivery/change-tool.js";
import { renderMarkdown } from "../delivery/render.js";
import { entry } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import type { SessionCourier } from "./courier.js";
import type { Dresser } from "./dresser.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const MOST_PREVIEW = 20_000;

/** For a file there is no call, only the new text. */
export type Made = Omit<MadeChange, "fields"> & Partial<Pick<MadeChange, "fields">>;

const refuse = (problem: string) => ({ ok: false, problem }) as const;

export class ChangeMaker {
  readonly #shared: Shared;
  readonly #dresser: Dresser;
  readonly #courier: SessionCourier;

  constructor(shared: Shared, { dresser, courier }: { dresser: Dresser; courier: SessionCourier }) {
    this.#shared = shared;
    this.#dresser = dresser;
    this.#courier = courier;
  }

  /** Exactly what would leave. */
  async make(draft: Draft, text: DraftText, maybe: DraftText[] = []): Promise<Result<Made>> {
    const settings = this.#shared.settings();
    const { id, label } = draft.destination;
    const connector = this.destination(id);
    if (connector?.kind !== "connector") {
      const { template, words } = settings.issue;
      const preview = renderMarkdown({ ...draft, text }, template, words).slice(0, MOST_PREVIEW);
      return { ok: true, value: { preview, text, stays: [] } };
    }
    const how = forChanges(connector);
    const issue = this.issueOf(draft, connector);
    if (!how || issue === undefined) return refuse(SAYS.change.gone);
    const options = await this.#dresser.optionsFor(settings, id, how);
    const made = changeCall(draft, text, { connector, issue, maybe }, options);
    if (made.ok || made.problem !== NO_FIELD) return made;
    return refuse(SAYS.change.noField(label));
  }

  issueOf({ id }: Draft, { changes }: ConnectorSettings): string | number | undefined {
    const sent = this.#courier.sentAs(id);
    return sent?.kind === "connector" && changes ? issueFor(changes.issue, sent.issue) : undefined;
  }

  /** The tracker as it changes issues. Undefined for a file. */
  how({ destination: { id } }: Draft): ConnectorSettings | undefined {
    const connector = this.destination(id);
    return connector?.kind === "connector" ? forChanges(connector) : undefined;
  }

  destination(id: string): DestinationSettings | undefined {
    return entry(this.#shared.settings().destinations, id);
  }
}
