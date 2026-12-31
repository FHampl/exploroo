/** Couriers that note what they are given and answer as a test tells them to. */
import type { ToolShape } from "../../delivery/change-tool.js";
import type { UploadLink } from "../../delivery/picture-call.js";
import type { PictureTools } from "../../delivery/picture-tools.js";
import type { CallOutcome, ConnectorCall, PictureFile, PluginCall, Result } from "../../ports.js";
import type { Couriers, FileDelivery, ReportDelivery } from "../ports.js";

const DONE: CallOutcome = { status: "done", link: "https://tracker.test/issue/1", says: "Created." };

export class FakeCouriers implements Couriers {
  readonly calls: ConnectorCall[] = [];
  readonly files: FileDelivery[] = [];
  readonly reports: ReportDelivery[] = [];
  /** One outcome per delivery, first in first out. Without one a delivery succeeds. */
  outcomes: (CallOutcome | "hang")[] = [];
  schema: Result<unknown> = { ok: true, value: { type: "object", properties: {} } };
  /** The tool beside it that changes an issue. */
  changer: Result<ToolShape | undefined> = { ok: true, value: undefined };
  /** Every call of a plug-in's tool, and how the plug-in answers. Without `plugin` each one says "ok". */
  readonly pluginCalls: PluginCall[] = [];
  readonly pluginStops: AbortSignal[] = [];
  plugin: ((call: PluginCall) => CallOutcome | "hang") | undefined;

  #outcome(): Promise<CallOutcome> {
    const outcome = this.outcomes.shift() ?? DONE;
    return outcome === "hang" ? new Promise(() => undefined) : Promise.resolve(outcome);
  }

  callConnector(call: ConnectorCall): Promise<CallOutcome> {
    this.calls.push(call);
    return this.#outcome();
  }

  writeFile(delivery: FileDelivery): Promise<CallOutcome> {
    this.files.push(delivery);
    return this.#outcome();
  }

  writeReport(delivery: ReportDelivery): Promise<CallOutcome> {
    this.reports.push(delivery);
    return this.#outcome();
  }

  callPlugin(call: PluginCall, signal: AbortSignal): Promise<CallOutcome> {
    // A copy, as the plug-in's process would get it.
    this.pluginCalls.push(JSON.parse(JSON.stringify(call)) as PluginCall);
    this.pluginStops.push(signal);
    const outcome = this.plugin?.(call) ?? { status: "done", says: "ok" };
    return outcome === "hang" ? new Promise(() => undefined) : Promise.resolve(outcome);
  }

  async toolSchema(): Promise<Result<unknown>> {
    return this.schema;
  }

  async changeTool(): Promise<Result<ToolShape | undefined>> {
    return this.changer;
  }

  /** The two tools that upload a picture, and what was sent to which address. */
  uploader: Result<PictureTools | undefined> = { ok: true, value: undefined };
  readonly uploads: { link: UploadLink; picture: PictureFile }[] = [];
  uploaded: Result<undefined> = { ok: true, value: undefined };

  async pictureTools(): Promise<Result<PictureTools | undefined>> {
    return this.uploader;
  }

  async sendPicture(link: UploadLink, picture: PictureFile): Promise<Result<undefined>> {
    this.uploads.push({ link, picture });
    return this.uploaded;
  }

  /** Everything that left, whatever the way. */
  get sent(): number {
    return this.calls.length + this.files.length + this.reports.length;
  }
}
