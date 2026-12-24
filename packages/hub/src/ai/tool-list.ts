/** The nine tools as JSON Schema, made from the protocol's own schemas, in an order that never changes. */
import { TOOL_NAMES, TOOLS, type ToolName } from "@exploroo/protocol";
import { z } from "zod";

export interface ToolDefinition {
  name: ToolName;
  description: string;
  inputSchema: Record<string, unknown> & { type: "object" };
}

function schemaOf(name: ToolName): ToolDefinition["inputSchema"] {
  const { $schema: _, ...schema } = z.toJSONSchema(TOOLS[name].input, { io: "input" });
  return { ...schema, type: "object" };
}

export const TOOL_LIST: readonly ToolDefinition[] = TOOL_NAMES.map((name) => ({
  name,
  description: TOOLS[name].about,
  inputSchema: schemaOf(name),
}));

export function isToolName(name: string): name is ToolName {
  return (TOOL_NAMES as readonly string[]).includes(name);
}
