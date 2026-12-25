/** Calls the tools of installed plug-ins at their three moments. The gate is asked each time, and a plug-in that fails or is late stops nothing. */
import type { Draft, PluginSettings } from "@exploroo/protocol";
import type { ApprovalRecord } from "../delivery/approvals.js";
import { draftMaterial, type PluginDestination, pictureNote } from "../delivery/plugin-material.js";
import { entry } from "../policy/same-json.js";
import type { CallOutcome, PluginCall, PluginMaterial, PluginPicture } from "../ports.js";
import type { Shared } from "./shared.js";
import { cardRemark, type PluginNote, type Thread } from "./threads.js";
import { SAYS } from "./words.js";

/** A little longer than the hub waits itself, so its own, more exact words win. */
const DELIVER_WITHIN_MS = 150_000;
/** A plug-in adds to the card only when it is quick. The AI is not kept waiting for it. */
const REMARK_WITHIN_MS = 1500;
const LOGGED_WITHIN_MS = 30_000;
const PICTURE_WITHIN_MS = 5000;
const MOST_NOTES = 3;
const GRANTS = ["draft", "journey", "trouble", "pictures"] as const;

type Grant = (typeof GRANTS)[number];
type Installed = [id: string, plugin: PluginSettings];

const refused = (problem: string): CallOutcome => ({ status: "refused", problem });
const NO_ANSWER: CallOutcome = { status: "unknown", problem: SAYS.delivery.noAnswer };

/** What a plug-in may know of a remark before there is a draft: the words, the place, and what was granted beside them. */
function remarkMaterial(thread: Thread, receives: readonly Grant[]): PluginMaterial {
  const words = thread.said.map(({ remark }) => remark.words);
  const { fresh } = thread;
  const name = `remark.${fresh?.format === "image/jpeg" ? "jpg" : "png"}`;
  const {
    format: type,
    width,
    height,
    data,
  } = fresh ?? { format: "image/png", width: 0, height: 0, data: "" };
  return {
    ...(receives.includes("draft")
      ? { draft: { remarkIds: [thread.id], words, place: cardRemark(thread).place } }
      : {}),
    ...(receives.includes("journey") ? { journey: thread.path } : {}),
    ...(receives.includes("trouble") ? { trouble: thread.trouble } : {}),
    ...(receives.includes("pictures")
      ? { pictures: fresh ? [{ name, type, width, height, data }] : [] }
      : {}),
  };
}

export class PluginCalls {
  readonly #shared: Shared;
  /** Plug-ins whose failure after a logged issue was said already. Said again only after one that worked. */
  readonly #told = new Set<string>();

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  /** `runs.issue`: the approved draft goes to the plug-in, exactly as the preview showed it. */
  async deliver(
    draft: Draft,
    destination: PluginDestination,
    sent: { fields: Record<string, unknown> | undefined; approval: ApprovalRecord },
  ): Promise<CallOutcome> {
    const plugin = entry(this.#shared.settings().plugins, destination.plugin);
    if (!plugin) return refused(SAYS.delivery.nothingSent(SAYS.plugin.gone(destination.plugin)));
    if (!sent.fields) return refused(SAYS.delivery.noFields);
    const shown: PluginMaterial = sent.fields;
    const material = shown.pictures ? { ...shown, pictures: await this.#picturesOf(draft) } : shown;
    const call = { pluginId: destination.plugin, settings: plugin, tool: destination.tool, material };
    const why = this.#denied(call, sent.approval);
    if (why !== undefined) return refused(SAYS.delivery.nothingSent(why));
    return this.#call("plugin.issue", DELIVER_WITHIN_MS, call);
  }

  /** `runs.remark`: starts the plug-ins beside the picture. The remark waits for both, and for neither long. */
  note(thread: Thread): void {
    thread.notes = [];
    const asked = this.#running("remark").slice(0, MOST_NOTES);
    if (asked.length === 0) return;
    const picture = thread.soon;
    const notes = Promise.all(asked.map((installed) => this.#forRemark(thread, installed, picture)));
    const noted = notes.then((all) => {
      thread.notes = all.flatMap((note) => note ?? []);
    });
    thread.soon = Promise.all([picture, noted]).then(() => undefined);
  }

  /**
   * `runs.logged`: tells the plug-ins that an issue was logged. Nobody waits for them.
   * Resolves when the pictures they were granted are read, so these can go from the disk.
   */
  async logged(draft: Draft): Promise<void> {
    const told = this.#running("logged");
    if (told.length === 0) return;
    // Read now, because the pictures of a logged issue are deleted right after this.
    const wanted = told.some(([, plugin]) => plugin.receives.includes("pictures"));
    const pictures = wanted ? this.#picturesOf(draft) : Promise.resolve([]);
    for (const installed of told) {
      this.#shared.guard.run("plugin.logged", () => this.#afterLogged(draft, installed, pictures));
    }
    await pictures;
  }

  #running(moment: "remark" | "logged"): Installed[] {
    const { plugins } = this.#shared.settings();
    return Object.entries(plugins).filter(([, plugin]) => plugin.runs[moment] !== undefined);
  }

  /** One plug-in's words for the card, or nothing when it is late, refused or silent. */
  async #forRemark(
    thread: Thread,
    [pluginId, plugin]: Installed,
    picture: Promise<void>,
  ): Promise<PluginNote | undefined> {
    const tool = plugin.runs.remark ?? "";
    const stop = new AbortController();
    const ask = async () => {
      if (plugin.receives.includes("pictures")) await picture;
      const call = { pluginId, settings: plugin, tool, material: remarkMaterial(thread, plugin.receives) };
      if (this.#denied(call) !== undefined) return undefined;
      return this.#shared.ports.couriers.callPlugin(call, stop.signal);
    };
    const { guard, log } = this.#shared;
    const outcome = await guard.within("plugin.remark", REMARK_WITHIN_MS, ask, undefined);
    if (!outcome) stop.abort();
    const text = outcome?.status === "done" ? outcome.says.trim() : "";
    log.note("plugin.remark", { added: text !== "" });
    return text === "" ? undefined : { label: plugin.label, text };
  }

  async #afterLogged(draft: Draft, installed: Installed, pictures: Promise<PluginPicture[]>): Promise<void> {
    const [pluginId, plugin] = installed;
    const handed = draftMaterial(draft, plugin.receives);
    const material = handed.pictures ? { ...handed, pictures: await pictures } : handed;
    const call = { pluginId, settings: plugin, tool: plugin.runs.logged ?? "", material };
    const why = this.#denied(call);
    const outcome =
      why === undefined ? await this.#call("plugin.logged", LOGGED_WITHIN_MS, call) : refused(why);
    if (outcome.status === "done") {
      this.#told.delete(pluginId);
      return;
    }
    if (this.#told.has(pluginId)) return;
    this.#told.add(pluginId);
    const { ports, talk } = this.#shared;
    talk.exploroo({ id: ports.clock.id("reply"), text: SAYS.plugin.notTold(plugin.label, outcome.problem) });
  }

  /** Why the gate does not let this call through, or nothing when it does. */
  #denied(call: PluginCall, approval?: ApprovalRecord): string | undefined {
    const hands = GRANTS.filter((grant) => call.material[grant] !== undefined);
    const { pluginId, tool } = call;
    const named = { pluginId, fingerprint: call.settings.fingerprint, tool, hands };
    const request = { kind: "plugin-call" as const, ...named, ...(approval ? { approval } : {}) };
    const verdict = this.#shared.ports.gate.decide(request);
    return verdict.verdict === "allow" ? undefined : verdict.why;
  }

  /** No answer in time counts as unknown: the call may have left, so it is never made again by itself. */
  async #call(event: string, ms: number, call: PluginCall): Promise<CallOutcome> {
    const stop = new AbortController();
    const { guard, ports } = this.#shared;
    const work = () => ports.couriers.callPlugin(call, stop.signal);
    const outcome = await guard.within(event, ms, work, NO_ANSWER);
    if (outcome === NO_ANSWER) stop.abort();
    return outcome;
  }

  /** The pictures of a draft with their bytes. One that cannot be read is left out. */
  async #picturesOf(draft: Draft): Promise<PluginPicture[]> {
    const { guard, ports } = this.#shared;
    const reads = draft.pictures.map(async (info) => {
      const read = () => ports.evidence.read(info.id);
      const picture = await guard.within("evidence.read", PICTURE_WITHIN_MS, read, undefined);
      return picture ? [{ ...pictureNote(info), data: picture.data }] : [];
    });
    return (await Promise.all(reads)).flat();
  }
}
