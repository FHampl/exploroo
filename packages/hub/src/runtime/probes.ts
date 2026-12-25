/** Looks whether the AI and the destination are ready, without a prompt, a call or a cost. */
import { basename } from "node:path";
import type { Health, HealthProbes } from "@exploroo/core";
import type { AiSettings, ConnectorSettings, DestinationSettings, Settings } from "@exploroo/protocol";
import { findAgent } from "../ai/agent/any-agent.js";
import type { AiDeps } from "../ai/index.js";
import { tokenAccount } from "../destinations/index.js";
import { placeFor } from "../destinations/place.js";
import { readSignIn } from "../destinations/sign-in.js";
import { appendTo, fileSize, findTool, type Keychain, toProblem } from "../platform/index.js";
import type { PluginStore } from "../plugins/index.js";
import { issuesFolder } from "./project-folder.js";

export interface ProbeParts {
  settings(): Settings;
  keychain: Keychain;
  aiDeps: AiDeps;
  plugins: Pick<PluginStore, "approvedFile">;
}

/** Finding an agent starts it twice, for its version and its sign-in. */
const REMEMBER_MS = 60_000;

const notReady = (says: string, fix: string): Health => ({ ready: false, says, fix });

function failed(error: unknown, doing: string): Health {
  const { problem, fix } = toProblem(error, doing);
  return { ready: false, says: problem, ...(fix ? { fix } : {}) };
}

async function lookAtAi(id: string, ai: AiSettings, { keychain, aiDeps }: ProbeParts): Promise<Health> {
  if (ai.via === "api") {
    return (await keychain.get(ai.provider))
      ? { ready: true, says: `There is a key for ${ai.label}.` }
      : notReady(`There is no key for ${ai.label} yet.`, `Run exploroo connect ${id} in a terminal.`);
  }
  const { advice, asksBeforeTools } = await findAgent({
    settings: ai,
    deps: aiDeps,
    folder: ai.folder ?? aiDeps.emptyFolder,
  });
  // Only the agents we know can be asked for their version and their sign-in.
  if (!asksBeforeTools) {
    return {
      ready: true,
      says: `${ai.label} is installed. Your first remark shows whether it is signed in.`,
    };
  }
  const says = `${ai.label} is installed${advice ? "" : ", new enough"} and signed in.`;
  return { ready: true, says, ...(advice ? { fix: advice } : {}) };
}

async function lookAtConnector(id: string, settings: ConnectorSettings, keychain: Keychain): Promise<Health> {
  const { label, server, heldBy } = settings;
  if (heldBy === "agent" || !server) {
    return { ready: true, says: `Your agent holds ${label}. It is used when you approve an issue.` };
  }
  const connect = `Run exploroo connect ${id} in a terminal.`;
  if ("command" in server) {
    const found = await findTool(server.command);
    const missing = `${basename(server.command)}, which ${label} needs, is not installed or cannot be found.`;
    return found
      ? { ready: true, says: `${label} is installed.` }
      : notReady(missing, "Install it, or set its full path in the settings.");
  }
  if (server.signIn === "token" && !(await keychain.get(tokenAccount(id)))) {
    return notReady(`There is no key for ${label} yet.`, connect);
  }
  if (server.signIn === "browser" && !(await readSignIn(keychain, id)).tokens) {
    return notReady(`You are not signed in to ${label}.`, connect);
  }
  return {
    ready: true,
    says: server.signIn === "none" ? `${label} is set up.` : `You are signed in to ${label}.`,
  };
}

async function lookAtFile(path: string, settings: Settings): Promise<Health> {
  const place = await placeFor(path, issuesFolder(settings));
  // Adding nothing changes nothing, and fails where adding an issue would fail.
  if ((await fileSize(place)) > 0) await appendTo(place, "", { private: false });
  return { ready: true, says: `Issues go to ${place}` };
}

/** Nothing starts here. The code, its approval and its grant are what a delivery needs. */
async function lookAtPlugin(
  { label, plugin: id, tool }: Extract<DestinationSettings, { kind: "plugin" }>,
  { settings, plugins }: ProbeParts,
): Promise<Health> {
  const installed = settings().plugins;
  const plugin = Object.hasOwn(installed, id) ? installed[id] : undefined;
  if (!plugin) {
    return notReady(
      `The plug-in for ${label} is not installed.`,
      "Ask for the plug-in again, or choose another destination.",
    );
  }
  if (!plugin.tools.includes(tool)) {
    return notReady(`You did not grant the tool ${tool} to ${plugin.label}.`, "Ask for the plug-in again.");
  }
  const approved = await plugins.approvedFile(id, plugin.fingerprint);
  if (!approved.ok) return notReady(approved.problem, approved.fix ?? "Ask for the plug-in again.");
  return { ready: true, says: `${plugin.label} is installed, with the code you approved.` };
}

async function lookAtDestination(id: string, one: DestinationSettings, parts: ProbeParts): Promise<Health> {
  if (one.kind === "connector") return lookAtConnector(id, one, parts.keychain);
  if (one.kind === "file") return lookAtFile(one.path, parts.settings());
  if (one.kind === "plugin") return lookAtPlugin(one, parts);
  return {
    ready: true,
    says: `Reports go to ${await placeFor(one.folder, issuesFolder(parts.settings()))}`,
  };
}

export function createProbes(parts: ProbeParts): HealthProbes {
  const known = new Map<string, { at: number; health: Promise<Health> }>();
  /** Only good news is remembered, so a repair shows at the next look. */
  const remembered = (key: string, look: () => Promise<Health>) => {
    const found = known.get(key);
    if (found && Date.now() - found.at < REMEMBER_MS) return found.health;
    const health = look();
    known.set(key, { at: Date.now(), health });
    void health.then(({ ready }) => ready || known.delete(key));
    return health;
  };
  return {
    ai: (id, ai) =>
      remembered(JSON.stringify([id, ai]), () =>
        lookAtAi(id, ai, parts).catch((error) => failed(error, `Looking for ${ai.label}`)),
      ),
    destination: (id, one) =>
      lookAtDestination(id, one, parts).catch((error) => failed(error, `Looking at ${one.label}`)),
  };
}
