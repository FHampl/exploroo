/** Chooses the adapter that the settings ask for. */
import type { AiAdapter } from "@exploroo/core";
import type { AiSettings } from "@exploroo/protocol";
import { AgentAdapter } from "./agent/adapter.js";
import type { AiDeps } from "./deps.js";
import { ModelAdapter } from "./model/adapter.js";

export function openAi(settings: AiSettings, deps: AiDeps): AiAdapter {
  return settings.via === "agent" ? new AgentAdapter(settings, deps) : new ModelAdapter(settings, deps);
}
