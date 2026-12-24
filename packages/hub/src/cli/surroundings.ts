/** What the commands look at: the settings in force, the keychain, and the same checks the hub makes. */
import { join } from "node:path";
import type { HealthProbes } from "@exploroo/core";
import type { AiDeps } from "../ai/index.js";
import {
  createKeychain,
  explorooPaths,
  type Here,
  here,
  type Keychain,
  type Paths,
  Refusal,
} from "../platform/index.js";
import { createPluginStore } from "../plugins/index.js";
import { systemClock } from "../runtime/clock.js";
import { createProbes } from "../runtime/probes.js";
import { type SettingsInForce, settingsInForce } from "../runtime/settings-in-force.js";
import { createSpeech, type Speech } from "../speech/index.js";
import type { Terminal } from "./terminal.js";

export interface Around {
  terminal: Terminal;
  where: Here;
  paths: Paths;
  settings: SettingsInForce;
  keychain: Keychain;
  aiDeps: AiDeps;
  probes: HealthProbes;
  speech: Speech;
}

const notHere = () => new Refusal("Only a running hub does this.");

export async function lookAround(terminal: Terminal): Promise<Around> {
  const where = here();
  const paths = explorooPaths(where);
  const settings = await settingsInForce(paths.settingsFile, systemClock);
  const keychain = createKeychain();
  const aiDeps: AiDeps = {
    gate: settings.gate,
    openHook: () => ({ ok: false, problem: notHere().message }),
    keychain,
    socket: {
      invite() {
        throw notHere();
      },
    },
    emptyFolder: join(paths.data, "empty"),
  };
  const probes = createProbes({
    settings: () => settings.book.current,
    keychain,
    aiDeps,
    plugins: createPluginStore(paths.plugins),
  });
  return {
    terminal,
    where,
    paths,
    settings,
    keychain,
    aiDeps,
    probes,
    speech: createSpeech({
      packs: paths.packs,
      settings: () => settings.book.current.speech,
      send() {},
      note() {},
      ahead: false,
    }),
  };
}
