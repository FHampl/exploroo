/** The two ways to reach any AI: an agent on this machine, or a model over an API. */
export { connectorsOf } from "./agent/connectors.js";
export { askForHabits } from "./agent/habits.js";
export { lookForChangeTool, lookForIssueTool, lookForPictureTools } from "./agent/look.js";
export type { AgentTool, AiDeps, AiLimits } from "./deps.js";
export { openAi } from "./open-ai.js";
