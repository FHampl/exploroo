/** Takes one approved draft to where it goes. The gate is asked for every call and every file, and nothing is sent twice. */
import type { DestinationSettings, Draft } from "@exploroo/protocol";
import type { ApprovalRecord } from "../delivery/approvals.js";
import type { Courier } from "../delivery/desk-ports.js";
import { type ReportSession, renderMarkdown, renderReport } from "../delivery/render.js";
import { picturePath } from "../delivery/values.js";
import type { Hook } from "../policy/requests.js";
import { entry, sameJson } from "../policy/same-json.js";
import type { CallOutcome, ConnectorCall, Result } from "../ports.js";
import type { AiRunner } from "./ai-runner.js";
import type { PluginCalls } from "./plugin-calls.js";
import type { PlacedPicture } from "./ports.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

/** A little longer than a courier waits itself, so its own, more exact words win. */
const DELIVER_WITHIN_MS = 150_000;
const PICTURE_WITHIN_MS = 5000;

const refused = (problem: string): CallOutcome => ({ status: "refused", problem });

/** Named by day, time and site, so the report of one session never lands on that of another. */
function reportName(site: string, at: number): string {
  const [day = "", time = ""] = new Date(at).toISOString().split("T");
  const name = site
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${day}-${time.slice(0, 5).replace(":", "")}-${name || "session"}`;
}

const newReport = (site: string, at: number): Report => ({
  session: { site, startedAt: at },
  name: reportName(site, at),
  drafts: [],
});

/** Joined the way the gate reads paths: as written in the settings, with forward slashes. */
const inFolder = (folder: string, path: string) =>
  (/[\\/]$/.test(folder) || folder === "" ? folder : `${folder}/`) + path;
const folderOf = (file: string) => file.slice(0, Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\")) + 1);

interface Report {
  session: ReportSession;
  name: string;
  drafts: Draft[];
}

type FileSettings = Extract<DestinationSettings, { kind: "file" | "report" }>;

interface Write<K extends FileSettings["kind"]> {
  draft: Draft;
  destination: Extract<FileSettings, { kind: K }>;
  approval: ApprovalRecord;
  pictures: PlacedPicture[];
}

export class SessionCourier implements Courier {
  readonly #shared: Shared;
  readonly #ai: AiRunner;
  readonly #plugins: PluginCalls;
  /** Approved calls an agent is about to make. The adapter asks for its hook with the call alone. */
  readonly #forAgent: { call: ConnectorCall; approval: ApprovalRecord }[] = [];
  #report: Report | undefined;

  constructor(shared: Shared, ai: AiRunner, plugins: PluginCalls) {
    this.#shared = shared;
    this.#ai = ai;
    this.#plugins = plugins;
  }

  /** One report for each session. */
  sessionStarted(site: string, at: number): void {
    this.#report = newReport(site, at);
  }

  sessionEnded(at: number): void {
    if (this.#report) this.#report.session.endedAt = at;
  }

  async send(
    draft: Draft,
    fields: Record<string, unknown> | undefined,
    approval: ApprovalRecord,
  ): Promise<CallOutcome> {
    const destination = entry(this.#shared.settings().destinations, draft.destination.id);
    if (!destination) return refused(SAYS.delivery.destinationGone);
    if (destination.kind === "plugin") return this.#plugins.deliver(draft, destination, { fields, approval });
    if (destination.kind !== "connector") return this.#write(draft, destination, approval);
    if (!fields) return refused(SAYS.delivery.noFields);
    const call = {
      destinationId: draft.destination.id,
      settings: destination,
      tool: destination.tool,
      fields,
    };
    return destination.heldBy === "agent" ? this.#throughAgent(call, approval) : this.#call(call, approval);
  }

  /** For the agent's adapter: opens the gate for the one call that a delivery is waiting to make, and for nothing else. */
  openHook(call: ConnectorCall): Result<Hook> {
    const at = this.#forAgent.findIndex(
      (waiting) =>
        waiting.call.destinationId === call.destinationId &&
        waiting.call.tool === call.tool &&
        sameJson(waiting.call.fields, call.fields),
    );
    const [waiting] = at < 0 ? [] : this.#forAgent.splice(at, 1);
    if (!waiting) return { ok: false, problem: "No approved issue is waiting for this call." };
    return this.#shared.ports.gate.openHook(waiting.call, waiting.approval);
  }

  /** A connector Exploroo holds: what is sent is what was approved, by construction (CHO-2.b). */
  async #call(call: ConnectorCall, approval: ApprovalRecord): Promise<CallOutcome> {
    const { gate, couriers } = this.#shared.ports;
    const hook = gate.openHook(call, approval);
    if (!hook.ok) return refused(SAYS.delivery.nothingSent(hook.problem));
    const { destinationId, tool, fields } = call;
    const verdict = gate.decide({ kind: "connector-call", destinationId, tool, fields });
    hook.value.close();
    if (verdict.verdict !== "allow") return refused(SAYS.delivery.nothingSent(verdict.why));
    return this.#inTime("courier.connector", (signal) => couriers.callConnector(call, signal));
  }

  /** A connector on the agent: the agent makes the call, and the gate compares its fields with the approved ones (CHO-2.c). */
  async #throughAgent(call: ConnectorCall, approval: ApprovalRecord): Promise<CallOutcome> {
    const ai = await this.#ai.ensure();
    const adapter = ai.ok ? ai.value : undefined;
    if (!adapter?.callConnector) return refused(SAYS.delivery.noAgent);
    const waiting = { call, approval };
    this.#forAgent.push(waiting);
    try {
      const send = (signal: AbortSignal) => adapter.callConnector?.(call, signal) ?? NEVER;
      return await this.#ai.lent(adapter, () => this.#inTime("courier.agent", send));
    } finally {
      const at = this.#forAgent.indexOf(waiting);
      if (at >= 0) this.#forAgent.splice(at, 1);
    }
  }

  async #write(draft: Draft, destination: FileSettings, approval: ApprovalRecord): Promise<CallOutcome> {
    const pictures = await this.#picturesOf(draft);
    return destination.kind === "file"
      ? this.#toFile({ draft, destination, approval, pictures })
      : this.#toReport({ draft, destination, approval, pictures });
  }

  async #toFile({ draft, destination, approval, pictures }: Write<"file">): Promise<CallOutcome> {
    const { gate, couriers } = this.#shared.ports;
    const { template, words } = this.#shared.settings().issue;
    const folder = folderOf(destination.path);
    const paths = [destination.path, ...pictures.map(({ path }) => `${folder}${path}`)];
    const verdict = gate.decide({ kind: "file-write", approval, paths });
    if (verdict.verdict !== "allow") return refused(SAYS.delivery.nothingSent(verdict.why));
    const text = renderMarkdown(draft, template, words);
    const delivery = { destinationId: draft.destination.id, settings: destination, text, pictures };
    return this.#inTime("courier.file", (signal) => couriers.writeFile(delivery, signal));
  }

  /** The report of a session grows with every issue. A draft sent outside one starts a report of its own. */
  async #toReport({ draft, destination, approval, pictures }: Write<"report">): Promise<CallOutcome> {
    const { gate, couriers, clock } = this.#shared.ports;
    const { template, words } = this.#shared.settings().issue;
    const report = this.#report ?? newReport(draft.place.origin, clock.now());
    this.#report = report;
    const inReport = (path: string) => inFolder(destination.folder, path);
    const paths = [inReport(`${report.name}.md`), ...pictures.map(({ path }) => inReport(path))];
    const verdict = gate.decide({ kind: "file-write", approval, paths });
    if (verdict.verdict !== "allow") return refused(SAYS.delivery.nothingSent(verdict.why));
    const text = renderReport([...report.drafts, draft], report.session, { template, words });
    const delivery = {
      destinationId: draft.destination.id,
      settings: destination,
      name: report.name,
      text,
      pictures,
    };
    const outcome = await this.#inTime("courier.report", (signal) => couriers.writeReport(delivery, signal));
    if (outcome.status === "done") report.drafts.push(draft);
    return outcome;
  }

  async #picturesOf(draft: Draft): Promise<PlacedPicture[]> {
    const { guard, ports } = this.#shared;
    const placed: PlacedPicture[] = [];
    for (const info of draft.pictures) {
      const read = () => ports.evidence.read(info.id);
      const picture = await guard.within("evidence.read", PICTURE_WITHIN_MS, read, undefined);
      if (picture) placed.push({ path: picturePath(info), picture });
    }
    return placed;
  }

  /** No answer in time counts as unknown: the call may have left, so it is never made again by itself (ISS-5.d). */
  async #inTime(event: string, work: (signal: AbortSignal) => Promise<CallOutcome>): Promise<CallOutcome> {
    const stop = new AbortController();
    const late: CallOutcome = { status: "unknown", problem: SAYS.delivery.noAnswer };
    const outcome = await this.#shared.guard.within(event, DELIVER_WITHIN_MS, () => work(stop.signal), late);
    if (outcome === late) stop.abort();
    return outcome;
  }
}

const NEVER: Promise<CallOutcome> = Promise.resolve(refused(SAYS.delivery.noAgent));
