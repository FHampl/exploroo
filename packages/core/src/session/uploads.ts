/** Brings the pictures of a logged issue to its tracker, one after the other. The issue is logged, whatever comes of it (SPD-3.f). */
import type { ConnectorSettings, Draft, PictureSettings, PictureUpload } from "@exploroo/protocol";
import type { ApprovalRecord, Approvals } from "../delivery/approvals.js";
import type { DeliveryDesk } from "../delivery/desk.js";
import {
  finishFields,
  type PictureFacts,
  startFields,
  uploadLink,
  withoutLinks,
} from "../delivery/picture-call.js";
import { issueNamed } from "../delivery/picture-tools.js";
import { entry, sameJson } from "../policy/same-json.js";
import type { CallOutcome, PictureFile, Result } from "../ports.js";
import type { LearnerParts } from "./change-learner.js";
import type { SessionCourier } from "./courier.js";
import { PictureLearner } from "./picture-learner.js";
import { whoseIs } from "./sent-as.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const READ_WITHIN_MS = 5000;
const SEND_WITHIN_MS = 60_000;
const DONE = { ok: true, value: undefined } as const;

export interface UploadParts extends LearnerParts {
  desk: DeliveryDesk;
  courier: SessionCourier;
  approvals: Approvals;
}

/** All that the steps of one upload share. */
interface Way {
  draft: Draft;
  connector: ConnectorSettings;
  pictures: PictureSettings;
  issue: string | number;
  by: ApprovalRecord["by"];
}

const refuse = (problem: string) => ({ ok: false, problem }) as const;
/** Base64 without counting its padding as bytes. */
const sizeOf = ({ data }: PictureFile) =>
  Math.floor((data.length * 3) / 4) - (/={1,2}$/.exec(data)?.[0].length ?? 0);

export class Uploads {
  readonly #shared: Shared;
  readonly #parts: UploadParts;
  readonly #learner: PictureLearner;
  /** By draft, the places of the pictures that the tracker has. Another try sends only the others. */
  readonly #arrived = new Map<string, Set<number>>();
  /** Drafts whose person pressed Upload before the tracker was known, each with the card that asks. */
  readonly #wanted = new Map<string, string>();

  constructor(shared: Shared, parts: UploadParts) {
    this.#shared = shared;
    this.#parts = parts;
    this.#learner = new PictureLearner(shared, parts);
  }

  /** An issue was just logged. Its approval covered the upload when the settings it left with name one. */
  async logged(draft: Draft): Promise<void> {
    const sent = this.#parts.courier.sentAs(draft.id);
    const connector = this.#connectorOf(draft);
    const isCovered =
      sent?.kind === "connector" && sent.pictures && sameJson(sent.pictures, connector?.pictures);
    if (isCovered && draft.picturesIn) await this.#upload(draft, sent.by);
  }

  /** The person pressed Upload. */
  async send(draftId: string): Promise<Result<undefined>> {
    const draft = this.#parts.desk.get(draftId);
    if (draft?.status !== "logged" || !draft.picturesIn) return refuse(SAYS.picture.gone);
    if (draft.upload?.status === "sending" || draft.upload?.status === "done") return DONE;
    const connector = this.#connectorOf(draft);
    if (!connector) return refuse(SAYS.change.otherPlace(draft.destination.label));
    if (connector.pictures) return this.#upload(draft, "person");
    const { id, label } = draft.destination;
    const learned = await this.#learner.learn({ id, label, connector });
    if (!learned.ok) return learned;
    if ("cannot" in learned.value) {
      this.#tell(draftId, { status: "cannot", problem: learned.value.cannot });
      return DONE;
    }
    this.#wanted.set(draftId, learned.value.askId);
    this.#tell(draftId, { status: "asked" });
    // The card may have been answered while a second press waited for the same look.
    this.settle();
    return DONE;
  }

  /** The settings are others now, or a card is closed. After a yes the issues where Upload was pressed go, after a no they rest. */
  settle(): void {
    for (const [draftId, askId] of this.#wanted) {
      const draft = this.#parts.desk.get(draftId);
      const isAllowed = draft !== undefined && this.#connectorOf(draft)?.pictures !== undefined;
      if (!isAllowed && this.#parts.asks.get(askId)) continue;
      this.#wanted.delete(draftId);
      if (isAllowed) this.#shared.guard.run("pictures.upload", () => this.send(draftId));
      else this.#tell(draftId, undefined);
    }
  }

  /** The connector the issue was made at, as it is now. */
  #connectorOf({ id, destination }: Draft): ConnectorSettings | undefined {
    const now = entry(this.#shared.settings().destinations, destination.id);
    const sent = this.#parts.courier.sentAs(id);
    const isSame = now?.kind === "connector" && sent?.kind === "connector" && sent.whose === whoseIs(now);
    return isSame ? now : undefined;
  }

  async #upload(draft: Draft, by: ApprovalRecord["by"]): Promise<Result<undefined>> {
    const connector = this.#connectorOf(draft);
    const sent = this.#parts.courier.sentAs(draft.id);
    if (!connector?.pictures || sent?.kind !== "connector") return refuse(SAYS.change.gone);
    const { pictures } = connector;
    const { label } = draft.destination;
    const issue = issueNamed(pictures.finish.issue, sent.issue);
    if (issue === undefined) {
      this.#tell(draft.id, { status: "cannot", problem: SAYS.upload.unnamed(label) });
      return DONE;
    }
    this.#tell(draft.id, { status: "sending" });
    const way = { draft, connector, pictures, issue, by };
    const arrived = this.#arrived.get(draft.id) ?? new Set<number>();
    this.#arrived.set(draft.id, arrived);
    let problem: string | undefined;
    for (let at = 0; at < draft.pictures.length && problem === undefined; at++) {
      if (arrived.has(at)) continue;
      // Whatever a tracker answers, "sending" has an end.
      const one = await this.#one(way, at).catch((error: unknown) => {
        this.#shared.log.problem("pictures.upload", error);
        return refuse(SAYS.upload.unreadable);
      });
      if (one.ok) arrived.add(at);
      else problem = one.problem;
    }
    this.#tell(
      draft.id,
      problem === undefined
        ? { status: "done" }
        : { status: "failed", problem: withoutLinks(problem).slice(0, 1000) },
    );
    this.#shared.log.note("pictures.uploaded", { arrived: arrived.size, all: draft.pictures.length });
    return DONE;
  }

  /** A link, the file, and the file on the issue. Each step passes the gate with a record of its own. */
  async #one(way: Way, at: number): Promise<Result<undefined>> {
    const { draft, pictures, issue } = way;
    const { guard, ports } = this.#shared;
    const read = () => ports.leftPictures.read(draft.picturesIn ?? "", at);
    const file = await guard.within("pictures.read", READ_WITHIN_MS, read, undefined);
    if (!file) return refuse(SAYS.picture.gone);
    const kind = file.format === "image/png" ? "png" : "jpg";
    const facts: PictureFacts = {
      name: `picture-${at + 1}.${kind}`,
      type: file.format,
      size: sizeOf(file),
      issue,
    };
    const start = startFields(pictures, facts);
    if (!start.ok) return start;
    const begun = await this.#call(way, pictures.start.tool, start.value);
    if (begun.status !== "done") return refuse(begun.problem);
    const placed = await this.#place(way, begun.data, file);
    if (!placed.ok) return placed;
    const finish = finishFields(pictures, facts, begun.data);
    if (!finish.ok) return finish;
    const ended = await this.#call(way, pictures.finish.tool, finish.value);
    return ended.status === "done" ? DONE : refuse(ended.problem);
  }

  #call({ draft, connector, issue, by }: Way, tool: string, fields: object): Promise<CallOutcome> {
    const { approvals, courier } = this.#parts;
    const call = {
      destinationId: draft.destination.id,
      settings: connector,
      tool,
      fields: { ...fields },
      step: "picture",
    } as const;
    return courier.connect(call, approvals.picture(draft, String(issue), by));
  }

  async #place({ draft, issue, by }: Way, answer: unknown, file: PictureFile): Promise<Result<undefined>> {
    const { guard, ports } = this.#shared;
    const link = uploadLink(answer, { type: file.format });
    if (!link.ok) return link;
    const { address } = link.value;
    const approval = this.#parts.approvals.picture(draft, String(issue), by);
    const verdict = ports.gate.decide({ kind: "picture-upload", approval, address });
    if (verdict.verdict !== "allow") return refuse(verdict.why);
    const stop = new AbortController();
    const late: Result<undefined> = refuse(SAYS.upload.late);
    const send = () => ports.couriers.sendPicture(link.value, file, stop.signal);
    const sent = await guard.within("pictures.send", SEND_WITHIN_MS, send, late);
    if (sent === late) stop.abort();
    return sent;
  }

  #tell(draftId: string, upload: PictureUpload | undefined): void {
    this.#parts.desk.amend(draftId, { upload });
  }
}
