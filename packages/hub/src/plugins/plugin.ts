/** Runs an approved plug-in in its own process and hands it only what its grants list. */
import type { CallOutcome, Result } from "@exploroo/core";
import type { PluginSettings } from "@exploroo/protocol";
import { callOnce, connectClient, listTools, type ToolInfo } from "../destinations/mcp-call.js";
import { StdioTransport, toProblem } from "../platform/index.js";
import type { PluginStore } from "./holding.js";

export type Material = PluginSettings["receives"][number];

export interface PluginRequest {
  id: string;
  settings: PluginSettings;
  store: PluginStore;
  startWithinMs?: number;
  answerWithinMs?: number;
}

export interface Plugin {
  /** Granted tools the plug-in really offers. */
  tools(): Promise<Result<ToolInfo[]>>;
  /** Refuses a tool that was not granted. Material that was not granted is left out before it is sent. */
  call(
    tool: string,
    material: Partial<Record<Material, unknown>>,
    signal?: AbortSignal,
  ): Promise<CallOutcome>;
  stop(): Promise<void>;
}

/**
 * Node's own permission model: the plug-in reads its folder and nothing else, writes nothing and starts nothing.
 * It is a seat belt, not a sandbox. Node 24 and older do not limit the network.
 */
const locked = (folder: string, file: string) => [
  "--permission",
  `--allow-fs-read=${folder}`,
  "--no-warnings",
  file,
];

export async function startPlugin(request: PluginRequest): Promise<Result<Plugin>> {
  const { id, settings, store, startWithinMs = 10_000, answerWithinMs = 30_000 } = request;
  const approved = await store.approvedFile(id, settings.fingerprint);
  if (!approved.ok) return approved;
  const { folder, file } = approved.value;
  try {
    const args = locked(folder, file);
    const transport = new StdioTransport({ command: process.execPath, args, folder, bare: true });
    const client = await connectClient(transport, startWithinMs);
    const granted = new Set(settings.tools);
    return {
      ok: true,
      value: {
        async tools() {
          try {
            const offered = await listTools(client, startWithinMs);
            return { ok: true, value: offered.filter(({ name }) => granted.has(name)) };
          } catch (error) {
            return toProblem(error, "Asking the plug-in for its tools");
          }
        },
        async call(tool, material, signal) {
          if (!granted.has(tool)) {
            return { status: "refused", problem: `You did not grant the tool ${tool} to ${settings.label}.` };
          }
          const fields = Object.fromEntries(
            settings.receives.filter((one) => material[one] !== undefined).map((one) => [one, material[one]]),
          );
          return callOnce(client, tool, fields, { timeoutMs: answerWithinMs, ...(signal ? { signal } : {}) });
        },
        stop: () => client.close(),
      },
    };
  } catch (error) {
    const problem = toProblem(error, `Starting ${settings.label}`);
    return { ...problem, fix: "Ask for the plug-in again, or remove it in the settings." };
  }
}
