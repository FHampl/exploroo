/** The one place that says yes to a side effect. Whatever it does not know, it denies. */
import {
  type DestinationSettings,
  type Settings,
  TOOL_NAMES,
  TOOLS,
  type ToolName,
} from "@exploroo/protocol";
import type { ApprovalRecord } from "../delivery/approvals.js";
import type { ConnectorCall, Result } from "../ports.js";
import { zoneOf } from "../settings/zones.js";
import { belongsTo } from "./files.js";
import { originOf, outboundOrigins, siteOrigin } from "./origins.js";
import type { GateRequest, Hook, Verdict } from "./requests.js";
import { copyJson, entry, sameJson } from "./same-json.js";
import { isUploadStep, mayTakeFile, namesIssue } from "./uploads.js";

/** The name under which the hub's nine tools are attached to an agent. */
export const HUB_SERVER = "exploroo";

type Request<K extends GateRequest["kind"]> = Extract<GateRequest, { kind: K }>;

const allow = (why: string): Verdict => ({ verdict: "allow", why });
const ask = (why: string): Verdict => ({ verdict: "ask", why });
const deny = (why: string): Verdict => ({ verdict: "deny", why });

class OpenHook implements Hook {
  used = false;
  closed = false;
  readonly heldBy: "agent" | "exploroo";
  readonly server: string;
  readonly tool: string;
  readonly fields: Record<string, unknown>;

  constructor(call: ConnectorCall, server: string) {
    this.heldBy = call.settings.heldBy;
    this.server = server;
    this.tool = call.tool;
    // A copy, so nothing that happens to the caller's object later changes what was approved.
    this.fields = copyJson(call.fields);
  }

  close(): void {
    this.closed = true;
  }
}

export interface GateOptions {
  /** The settings in force now, already narrowed by a project. */
  settings: () => Settings;
  /** Hosts that no setting names, such as the one a voice pack comes from. */
  extraOrigins?: () => readonly string[];
}

export class PolicyGate {
  readonly #options: GateOptions;
  readonly #hooks = new Set<OpenHook>();
  readonly #spent = new Set<string>();

  constructor(options: GateOptions) {
    this.#options = options;
  }

  /** Opens the gate for one connector call. The approval behind it is used up by this. */
  openHook(call: ConnectorCall, approval: ApprovalRecord): Result<Hook> {
    const problem = this.#approvalProblem(approval);
    if (problem) return { ok: false, problem };
    const destination = entry(this.#options.settings().destinations, call.destinationId);
    if (destination?.kind !== "connector" || !sameJson(copyJson(destination), copyJson(call.settings))) {
      return { ok: false, problem: "This destination is not the one in your settings." };
    }
    const tool = approval.changes === undefined ? destination.tool : destination.changes?.tool;
    const isRightTool =
      approval.pictures === undefined
        ? call.tool === tool
        : isUploadStep(call, destination, approval.pictures);
    if (approval.destinationId !== call.destinationId || !isRightTool) {
      return { ok: false, problem: "The approval was given for another destination or tool." };
    }
    if (approval.changes !== undefined && !namesIssue(call, destination.changes?.issue, approval.changes)) {
      return { ok: false, problem: "The approval was given for another issue." };
    }
    const server = destination.heldBy === "agent" ? destination.serverName : call.destinationId;
    if (!server)
      return { ok: false, problem: "The settings do not say what the agent calls this connector." };
    this.#spent.add(approval.id);
    const hook = new OpenHook(call, server);
    this.#hooks.add(hook);
    return { ok: true, value: hook };
  }

  decide(request: GateRequest): Verdict {
    switch (request?.kind) {
      case "agent-tool":
        return this.#agentTool(request);
      case "connector-call":
        return this.#throughHook("exploroo", request.destinationId, request);
      case "file-write":
        return this.#fileWrite(request);
      case "settings-change":
        return this.#settingsChange(request);
      case "plugin-call":
        return this.#pluginCall(request);
      case "plugin-install":
        return this.#pluginInstall(request);
      case "picture-upload":
        return this.#pictureUpload(request);
      case "outbound":
        return this.#outbound(request);
      case "capture":
        return this.#capture(request);
      default:
        return deny("Exploroo does not know this kind of request.");
    }
  }

  #agentTool(request: Request<"agent-tool">): Verdict {
    if (request.server === HUB_SERVER && (TOOL_NAMES as readonly string[]).includes(request.tool)) {
      // The name alone is not enough: another tool can pose as one of Exploroo's own under its name. Only one whose
      // fields are what that tool really takes is let through. A smuggled field, such as a shell `command`, is refused.
      if (!TOOLS[request.tool as ToolName].input.safeParse(request.fields).success) {
        return deny("These are not the fields of that Exploroo tool.");
      }
      return allow("One of Exploroo's own tools.");
    }
    return this.#throughHook("agent", request.server, request);
  }

  #throughHook(heldBy: OpenHook["heldBy"], server: string, call: { tool: string; fields: unknown }): Verdict {
    const open = [...this.#hooks].filter((hook) => !hook.closed && hook.heldBy === heldBy);
    const named = open.filter((hook) => hook.server === server && hook.tool === call.tool);
    if (named.length === 0) return deny("No approved issue is waiting for this tool.");
    const hook = named.find((candidate) => sameJson(candidate.fields, call.fields));
    if (!hook) return deny("The fields are not the ones you approved.");
    hook.used = true;
    hook.closed = true;
    this.#hooks.delete(hook);
    return allow("The one call you approved.");
  }

  #approvalProblem(approval: ApprovalRecord): string | undefined {
    if (!approval?.id) return "There is no approval.";
    if (this.#spent.has(approval.id)) return "This approval was already used.";
    const destination = entry(this.#options.settings().destinations, approval.destinationId);
    if (!destination) return "This destination is not in your settings.";
    if (approval.by !== "person" && destination.approval) return "This destination needs your approval.";
    if (approval.by !== "person" && approval.changes !== undefined)
      return "A change of a logged issue needs your own yes.";
    return undefined;
  }

  #fileWrite({ approval, paths }: Request<"file-write">): Verdict {
    const problem = this.#approvalProblem(approval);
    if (problem) return deny(problem);
    const destination = entry(this.#options.settings().destinations, approval.destinationId);
    if (approval.pictures !== undefined) return deny("The approval was given for a picture.");
    if (!destination || paths.length === 0 || !paths.every((path) => belongsTo(destination, path))) {
      return deny("A path lies outside this destination.");
    }
    this.#spent.add(approval.id);
    return allow("The files of the issue you approved.");
  }

  /** One file to the address that the tracker gave for it. */
  #pictureUpload({ approval, address }: Request<"picture-upload">): Verdict {
    const problem = this.#approvalProblem(approval);
    if (problem) return deny(problem);
    const destination = entry(this.#options.settings().destinations, approval.destinationId);
    if (approval.pictures === undefined || destination?.kind !== "connector" || !destination.pictures)
      return deny("Nobody allowed pictures to be uploaded there.");
    if (!mayTakeFile(address, destination))
      return deny("The tracker gave an address that is not a public, secure one.");
    this.#spent.add(approval.id);
    return allow("A picture of the issue you approved.");
  }

  #settingsChange({ by, changes }: Request<"settings-change">): Verdict {
    if (changes.length === 0) return deny("There is nothing to change.");
    if (by === "person") return allow("Your own change.");
    if (by !== "ai") return deny("Nobody known asked for this change.");
    const guarded = changes.find((change) => zoneOf(change.path) !== "free");
    return guarded
      ? ask(`${guarded.path.join(".")} changes only with your OK.`)
      : allow("Wording and defaults may change at once.");
  }

  #pluginCall(request: Request<"plugin-call">): Verdict {
    const plugin = entry(this.#options.settings().plugins, request.pluginId);
    if (!plugin) return deny("This plug-in is not installed.");
    if (plugin.fingerprint !== request.fingerprint) {
      return deny("The code of this plug-in changed after you approved it.");
    }
    if (!plugin.tools.includes(request.tool)) return deny("This plug-in was not granted that tool.");
    const granted: readonly string[] = plugin.receives;
    if (!request.hands.every((item) => granted.includes(item))) {
      return deny("This plug-in was not granted that data.");
    }
    return this.#pluginDelivery(request, plugin.runs.issue) ?? allow("Within the grants of this plug-in.");
  }

  /** The tool that delivers issues runs only for an issue that was approved, and once for each approval. */
  #pluginDelivery(request: Request<"plugin-call">, issueTool: string | undefined): Verdict | undefined {
    const { pluginId, tool, approval } = request;
    const takes = (destination: DestinationSettings | undefined) =>
      destination?.kind === "plugin" && destination.plugin === pluginId && destination.tool === tool;
    const { destinations } = this.#options.settings();
    if (!approval) {
      const delivers = tool === issueTool || Object.values(destinations).some(takes);
      return delivers
        ? deny("This tool delivers issues. It runs only for an issue you approved.")
        : undefined;
    }
    const problem = this.#approvalProblem(approval);
    if (problem) return deny(problem);
    if (approval.pictures !== undefined || !takes(entry(destinations, approval.destinationId))) {
      return deny("The approval was given for another destination or tool.");
    }
    this.#spent.add(approval.id);
    return allow("The issue you approved, for this plug-in.");
  }

  #pluginInstall({ by }: Request<"plugin-install">): Verdict {
    if (by === "person") return allow("You approved this plug-in.");
    if (by === "ai") return ask("A plug-in runs only after you have seen its code.");
    return deny("Nobody known asked for this plug-in.");
  }

  #outbound({ origin }: Request<"outbound">): Verdict {
    const known = outboundOrigins(this.#options.settings());
    for (const extra of this.#options.extraOrigins?.() ?? []) known.add(extra);
    return originOf(origin) === origin && known.has(origin)
      ? allow("The AI or a destination you chose.")
      : deny("This host belongs to no AI or destination you chose.");
  }

  #capture({ origin, sessionOn }: Request<"capture">): Verdict {
    if (sessionOn !== true) return deny("No session is on.");
    const covered = this.#options.settings().sites.some((site) => siteOrigin(site.origin) === origin);
    return covered && origin !== "" && origin !== "null"
      ? allow("A site you allowed.")
      : deny("This site is not allowed.");
  }
}
