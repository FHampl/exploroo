/** Adding a tracker by picking a connector that the AI already has. It reads and proposes. Only the person's click saves. */
import type {
  ConnectorSource,
  FoundConnector,
  TrackerAsk,
  TrackerProposal,
  TrackersMessage,
} from "@exploroo/protocol";
import { withHabits } from "../delivery/habits.js";
import { proposeMapping } from "../delivery/propose-mapping.js";
import { fieldsOf } from "../delivery/tool-schema.js";
import { entry, isRecord } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import type { Habits, IssueTool } from "./ports.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const FIND_WITHIN_MS = 20_000;
const READ_WITHIN_MS = 90_000;
const LEARN_WITHIN_MS = 90_000;
const MOST_CONNECTORS = 200;
const MOST_HELP = 400;

type Told = Omit<TrackersMessage, "type">;

/** What it is, in the AI's words, or else what the tool says about the field itself. */
function askFor(name: string, { inputSchema, help = {} }: IssueTool): TrackerAsk {
  const field = entry(fieldsOf(inputSchema).properties, name);
  const said = entry(help, name) ?? (isRecord(field) ? field.description : undefined);
  const text = typeof said === "string" ? said.trim() : "";
  return { field: name, name, help: text.slice(0, MOST_HELP), options: [], required: true };
}

/** An issue without its title or text would be an empty one, so such a tool is of no use. */
function proposalFrom(from: ConnectorSource, found: IssueTool): Result<TrackerProposal> {
  const { tool, inputSchema } = found;
  const { fields, missing } = proposeMapping(inputSchema);
  const texts = Object.values(fields).map(({ text }) => text);
  const says = (part: string) => texts.some((text) => text.includes(part));
  if (!says("{title}") || !says("{body}")) return { ok: false, problem: SAYS.trackers.noText(tool) };
  const asks = missing.map((name) => askFor(name, found));
  return { ok: true, value: { from, tool, fields, asks, learned: [] } };
}

export class Trackers {
  readonly #shared: Shared;
  #found: FoundConnector[] | undefined;
  /** Counts the clicks, so a slow answer never lands on top of a newer one. */
  #click = 0;
  #stop: AbortController | undefined;

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  async find(): Promise<void> {
    const { guard, ports } = this.#shared;
    const isLatest = this.#clicked();
    this.#tell({ busy: "finding" });
    const late: Result<FoundConnector[]> = { ok: false, problem: SAYS.trackers.notFound };
    const found = await guard.within("trackers.find", FIND_WITHIN_MS, () => ports.connectors.list(), late);
    if (!isLatest()) return;
    this.#found = found.ok ? found.value.slice(0, MOST_CONNECTORS) : [];
    this.#tell(found.ok ? {} : { problem: SAYS.trackers.problem(found) });
  }

  async read(picked: ConnectorSource): Promise<void> {
    const { guard, ports } = this.#shared;
    const isLatest = this.#clicked();
    const stop = new AbortController();
    this.#stop = stop;
    this.#tell({ busy: "reading", picked });
    const late: Result<IssueTool> = { ok: false, problem: SAYS.trackers.notRead(picked.name) };
    const look = () => ports.connectors.issueTool(picked, stop.signal);
    const tool = await guard.within("trackers.read", READ_WITHIN_MS, look, late);
    if (tool === late) stop.abort();
    if (!isLatest()) return;
    const proposed = tool.ok ? proposalFrom(picked, tool.value) : tool;
    if (!tool.ok || !proposed.ok) {
      this.#tell({
        picked,
        problem: SAYS.trackers.problem(proposed as Extract<typeof proposed, { ok: false }>),
      });
      return;
    }
    this.#tell({ picked, proposal: proposed.value, busy: "learning" });
    const proposal = await this.#learn(proposed.value, tool.value, stop);
    if (isLatest()) this.#tell({ picked, proposal });
  }

  /** What was read is good without it, so nothing here is a problem for the person. */
  async #learn(read: TrackerProposal, tool: IssueTool, stop: AbortController): Promise<TrackerProposal> {
    const { guard, ports, log } = this.#shared;
    const late: Result<Habits> = { ok: false, problem: "" };
    const ask = () => ports.connectors.habits(read.from, tool, stop.signal);
    const habits = await guard.within("trackers.learn", LEARN_WITHIN_MS, ask, late);
    if (habits === late) stop.abort();
    if (!habits.ok) return read;
    const { fields, asks, learned } = withHabits(read, habits.value, tool.inputSchema);
    log.note("trackers.learned", {
      known: habits.value.known.length,
      used: learned.length,
      asks: asks.length,
    });
    return { ...read, fields, asks, learned };
  }

  #clicked(): () => boolean {
    this.#stop?.abort();
    this.#stop = undefined;
    const click = ++this.#click;
    return () => click === this.#click;
  }

  #tell(told: Told): void {
    this.#shared.send({ type: "trackers", ...(this.#found ? { found: this.#found } : {}), ...told });
  }
}
