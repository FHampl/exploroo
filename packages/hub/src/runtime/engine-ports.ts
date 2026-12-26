/** Joins the session engine to the real parts: settings, disk, AI, couriers, speech and log. */
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { ConnectorCall, EnginePorts, Hook, Result } from "@exploroo/core";
import type { FromHub, Settings } from "@exploroo/protocol";
import { type AgentTool, type AiDeps, openAi } from "../ai/index.js";
import { placedPicture } from "../destinations/index.js";
import {
  type Keychain,
  type LocalSocket,
  type Log,
  openTextFile,
  type Paths,
  toProblem,
} from "../platform/index.js";
import type { PluginRunner, PluginStore } from "../plugins/index.js";
import { createSpeech } from "../speech/index.js";
import { createEvidenceStore, createLeftPictures } from "../storage/index.js";
import { createAgentConnectors } from "./agent-connectors.js";
import { systemClock } from "./clock.js";
import { createCouriers } from "./couriers.js";
import { deliveredBefore } from "./delivered-before.js";
import type { Pending } from "./pending.js";
import { createProbes } from "./probes.js";
import { uploadsFolder } from "./project-folder.js";
import type { SettingsInForce } from "./settings-in-force.js";

export interface HubParts {
  paths: Paths;
  keychain: Keychain;
  socket: Pick<LocalSocket, "invite">;
  settings: SettingsInForce;
  pending: Pending;
  log: Log;
  plugins: { store: PluginStore; runner: PluginRunner };
  send(message: FromHub): void;
  /** The engine's own, which opens the gate only for the call an approved draft is waiting to make. */
  openHook(call: ConnectorCall): Result<Hook>;
}

/** The connector on the agent that issues go to now, so its session can be started ahead. */
function agentConnectors({ destination, destinations }: Settings): AgentTool[] {
  const chosen = destinations[destination];
  if (chosen?.kind !== "connector" || chosen.heldBy !== "agent" || !chosen.serverName) return [];
  const { serverName: server, tool, folder } = chosen;
  return [{ server, tool, ...(folder ? { folder } : {}) }];
}

export function enginePorts(parts: HubParts): EnginePorts {
  const { paths, keychain, socket, settings, pending, log, send, openHook, plugins } = parts;
  const { book, gate } = settings;
  const current = () => book.current;
  const capBytes = () => current().storage.capMegabytes * 1_000_000;
  const aiDeps: AiDeps = { gate, openHook, keychain, socket, emptyFolder: join(paths.data, "empty") };
  const speech = createSpeech({
    packs: paths.packs,
    settings: () => current().speech,
    send,
    note: log.note,
  });
  const delivered = deliveredBefore(join(paths.data, "delivered-before.json"));
  return {
    send,
    clock: systemClock,
    timers: {
      after(ms, run) {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
    },
    fingerprint: (text) => createHash("sha256").update(text).digest("hex"),
    settings: book,
    saveSettings: settings.save,
    settingsFile: paths.settingsFile,
    gate,
    drafts: pending.drafts,
    remarks: pending.remarks,
    evidence: createEvidenceStore(paths.evidence, capBytes),
    leftPictures: createLeftPictures(uploadsFolder(), capBytes),
    openAi: (ai) => openAi(ai, { ...aiDeps, connectors: agentConnectors(current()) }),
    speech: speech.engine,
    voicePacks: speech.packs,
    speaker: speech.speaker,
    couriers: createCouriers({ settings: current, keychain, plugins: plugins.runner }),
    connectors: createAgentConnectors(current, aiDeps),
    openFile: (path) =>
      openTextFile(path).then(
        () => ({ ok: true, value: undefined }),
        (error) => toProblem(error, "Opening the file"),
      ),
    placedPicture: (file, path) => placedPicture(file, path).catch(() => undefined),
    plugins: plugins.store,
    probes: createProbes({ settings: current, keychain, aiDeps, plugins: plugins.store }),
    deliveredBefore: delivered.has,
    noteDelivered: delivered.note,
    log,
  };
}
