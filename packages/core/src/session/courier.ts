/** Takes one approved draft to where it goes. The gate is asked for every call and every file, and nothing is sent twice. */
import type { DestinationSettings, Draft } from "@exploroo/protocol";
import type { ApprovalRecord } from "../delivery/approvals.js";
import type { Courier } from "../delivery/desk-ports.js";
import { issuePage, namesFrom } from "../delivery/issue-page.js";
import { renderMarkdown, renderReport } from "../delivery/render.js";
import { picturePath } from "../delivery/values.js";
import type { Hook } from "../policy/requests.js";
import { entry, sameJson } from "../policy/same-json.js";
import type { CallOutcome, ConnectorCall, Result } from "../ports.js";
import type { AiRunner } from "./ai-runner.js";
import { picturesOf } from "./left-pictures.js";
import type { PluginCalls } from "./plugin-calls.js";
import type { PlacedPicture } from "./ports.js";
import { folderOf, inFolder, newReport, type Report } from "./report-place.js";
import { type Sent, whoseIs } from "./sent-as.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

/** A little longer than a courier waits itself, so its own, more exact words win. */
const DELIVER_WITHIN_MS = 150_000;

const refused = (problem: string): CallOutcome => ({ status: "refused", problem });

const noAnswerTo = ({ isChange, step }: ConnectorCall) =>
  step ? SAYS.upload.noAnswer : isChange ? SAYS.change.noAnswer : SAYS.delivery.noAnswer;

type FileSettings = Extract<DestinationSettings, { kind: "file" | "report" }>;

interface Write<K extends FileSettings["kind"]> {
  draft: Draft;
  destination: Extract<FileSettings, { kind: K }>;
  approval: ApprovalRecord;
  pictures: PlacedPicture[];
  replaces?: string;
}

export class SessionCourier implements Courier {
  readonly #shared: Shared;
  readonly #ai: AiRunner;
  readonly #plugins: PluginCalls;
  /** Approved calls an agent is about to make. The adapter asks for its hook with the call alone. */
  readonly #forAgent: { call: ConnectorCall; approval: ApprovalRecord }[] = [];
  #report: Report | undefined;
  /** What each logged issue became where it went. Lives as long as this hub. */
  readonly #sent = new Map<string, Sent>();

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
    if (destination.kind === "plugin") {
      this.#sent.set(draft.id, { kind: "plugin" });
      return this.#plugins.deliver(draft, destination, { fields, approval });
    }
    if (destination.kind !== "connector") return this.#write(draft, destination, approval);
    if (!fields) return refused(SAYS.delivery.noFields);
    const call = {
      destinationId: draft.destination.id,
      settings: destination,
      tool: destination.tool,
      fields,
    };
    const outcome = await this.connect(call, approval);
    if (outcome.status !== "done") return outcome;
    const names = namesFrom(outcome, destination.page);
    this.#sent.set(draft.id, {
      kind: "connector",
      whose: whoseIs(destination),
      issue: names ?? {},
      pictures: destination.pictures,
      by: approval.by,
    });
    const page = issuePage(destination.page, names);
    return page ? { ...outcome, link: page } : outcome;
  }

  /** What became of a logged issue. Undefined when an earlier hub sent it. */
  sentAs(draftId: string): Sent | undefined {
    return this.#sent.get(draftId);
  }

  /** Makes one approved call, whoever holds the connector. */
  connect(call: ConnectorCall, approval: ApprovalRecord): Promise<CallOutcome> {
    return call.settings.heldBy === "agent" ? this.#throughAgent(call, approval) : this.#call(call, approval);
  }

  /** Puts the new text of a logged issue in the place of its old one. Its pictures lie there already. */
  async rewrite(draft: Draft, approval: ApprovalRecord): Promise<CallOutcome> {
    const sent = this.#sent.get(draft.id);
    if (sent?.kind === "file") {
      const { destination, text: replaces } = sent;
      return this.#toFile({ draft, destination, approval, pictures: [], replaces });
    }
    const destination = entry(this.#shared.settings().destinations, draft.destination.id);
    if (sent?.kind !== "report" || destination?.kind !== "report") return refused(SAYS.change.gone);
    return this.#toReport({ draft, destination, approval, pictures: [] });
  }

  /** A report is written whole, so only the one of this session can be written again. */
  isInReport(draftId: string): boolean {
    return this.#report?.drafts.some(({ id }) => id === draftId) === true;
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
    return this.#inTime(
      "courier.connector",
      (signal) => couriers.callConnector(call, signal),
      noAnswerTo(call),
    );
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
      return await this.#ai.lent(adapter, () => this.#inTime("courier.agent", send, noAnswerTo(call)));
    } finally {
      const at = this.#forAgent.indexOf(waiting);
      if (at >= 0) this.#forAgent.splice(at, 1);
    }
  }

  async #write(draft: Draft, destination: FileSettings, approval: ApprovalRecord): Promise<CallOutcome> {
    const found = await picturesOf(this.#shared, draft);
    const pictures = found.map(({ info, picture }) => ({ path: picturePath(info), picture }));
    return destination.kind === "file"
      ? this.#toFile({ draft, destination, approval, pictures })
      : this.#toReport({ draft, destination, approval, pictures });
  }

  async #toFile({ draft, destination, approval, pictures, replaces }: Write<"file">): Promise<CallOutcome> {
    const { gate, couriers } = this.#shared.ports;
    const { template, words } = this.#shared.settings().issue;
    const folder = folderOf(destination.path);
    const paths = [destination.path, ...pictures.map(({ path }) => `${folder}${path}`)];
    const verdict = gate.decide({ kind: "file-write", approval, paths });
    if (verdict.verdict !== "allow") return refused(SAYS.delivery.nothingSent(verdict.why));
    const text = renderMarkdown(draft, template, words);
    const place = { destinationId: draft.destination.id, settings: destination };
    const delivery = { ...place, text, pictures, ...(replaces === undefined ? {} : { replaces }) };
    const outcome = await this.#inTime("courier.file", (signal) => couriers.writeFile(delivery, signal));
    if (outcome.status === "done") this.#sent.set(draft.id, { kind: "file", destination, text });
    return outcome;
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
    const isThere = report.drafts.some(({ id }) => id === draft.id);
    const drafts = isThere
      ? report.drafts.map((one) => (one.id === draft.id ? draft : one))
      : [...report.drafts, draft];
    const text = renderReport(drafts, report.session, { template, words });
    const delivery = {
      destinationId: draft.destination.id,
      settings: destination,
      name: report.name,
      text,
      pictures,
    };
    const outcome = await this.#inTime("courier.report", (signal) => couriers.writeReport(delivery, signal));
    if (outcome.status === "done") {
      // Another issue may have joined the report meanwhile.
      const at = report.drafts.findIndex(({ id }) => id === draft.id);
      report.drafts.splice(at < 0 ? report.drafts.length : at, at < 0 ? 0 : 1, draft);
      this.#sent.set(draft.id, { kind: "report" });
    }
    return outcome;
  }

  /** No answer in time counts as unknown: the call may have left, so it is never made again by itself (ISS-5.d). */
  async #inTime(
    event: string,
    work: (signal: AbortSignal) => Promise<CallOutcome>,
    problem: string = SAYS.delivery.noAnswer,
  ): Promise<CallOutcome> {
    const stop = new AbortController();
    const late: CallOutcome = { status: "unknown", problem };
    const outcome = await this.#shared.guard.within(event, DELIVER_WITHIN_MS, () => work(stop.signal), late);
    if (outcome === late) stop.abort();
    return outcome;
  }
}

const NEVER: Promise<CallOutcome> = Promise.resolve(refused(SAYS.delivery.noAgent));
