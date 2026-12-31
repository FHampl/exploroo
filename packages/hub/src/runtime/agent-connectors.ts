/** The connectors of the AI in use, for adding a tracker without filling in a form. */
import type { AgentConnectors } from "@exploroo/core";
import type { Settings } from "@exploroo/protocol";
import {
  type AiDeps,
  askForHabits,
  connectorsOf,
  lookForChangeTool,
  lookForIssueTool,
  lookForPictureTools,
} from "../ai/index.js";

export function createAgentConnectors(settings: () => Settings, deps: AiDeps): AgentConnectors {
  const inUse = () => settings().ais[settings().ai];
  const none = { ok: false, problem: "There is no AI in use." } as const;
  return {
    async list() {
      const ai = inUse();
      return ai ? connectorsOf(ai, deps) : none;
    },
    async issueTool({ name, folder }, signal) {
      const ai = inUse();
      if (ai?.via !== "agent") return none;
      return lookForIssueTool({ settings: ai, deps, server: name, ...(folder ? { folder } : {}), signal });
    },
    async changeTool({ name, folder }, createTool, signal) {
      const ai = inUse();
      if (ai?.via !== "agent") return none;
      const look = { settings: ai, deps, server: name, ...(folder ? { folder } : {}), signal };
      return lookForChangeTool(look, createTool);
    },
    async pictureTools({ name, folder }, signal) {
      const ai = inUse();
      if (ai?.via !== "agent") return none;
      return lookForPictureTools({
        settings: ai,
        deps,
        server: name,
        ...(folder ? { folder } : {}),
        signal,
      });
    },
    async habits({ name, folder }, tool, signal) {
      const ai = inUse();
      if (ai?.via !== "agent") return none;
      const look = { settings: ai, deps, server: name, ...(folder ? { folder } : {}), signal };
      return askForHabits(look, tool);
    },
  };
}
