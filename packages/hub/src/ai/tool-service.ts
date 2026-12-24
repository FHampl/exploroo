/** The hub's end of the tool bridge: lets one bridge in and answers its calls from the tool host. */
import { fileURLToPath } from "node:url";
import type { ToolAnswer, ToolHost } from "@exploroo/core";
import type { LocalLine } from "../platform/index.js";
import { type Answer, Call } from "./bridge-messages.js";
import type { AiDeps } from "./deps.js";
import { isToolName, TOOL_LIST } from "./tool-list.js";

export interface BridgeStart {
  command: string;
  args: string[];
  env: Record<string, string>;
  /** False when no spare start is left. A remark that began then could lose its tools half way. */
  works(): boolean;
  cancel(): void;
}

/**
 * Codex restarts the bridge on its own, at least once in a session, with the environment it had the first time.
 * So a session gets a few tokens. Each still lets in one connection, once, and only the newest line stays open.
 */
const STARTS = 5;

/** A tool that breaks must not break the turn, and its error may hold things the AI should not read. */
export async function callTool(tools: ToolHost, name: string, input: unknown): Promise<ToolAnswer> {
  if (!isToolName(name)) return { ok: false, text: "Exploroo has no tool with this name." };
  try {
    return await tools.call(name, input);
  } catch {
    return { ok: false, text: "This tool did not work. Go on without it." };
  }
}

function serve(line: LocalLine, tools: ToolHost): void {
  const send = (message: unknown) => line.send(message).catch(() => line.close());
  line.onMessage(async (message) => {
    const call = Call.safeParse(message);
    if (!call.success) return line.close();
    const { id, name, input } = call.data;
    const { ok, text, picture } = await callTool(tools, name, input);
    await send({ id, ok, text, ...(picture ? { picture } : {}) } satisfies Answer);
  });
  void send({ tools: TOOL_LIST });
}

export function inviteBridge(tools: ToolHost, { socket, bridgeArgs }: AiDeps): BridgeStart {
  let open: LocalLine | undefined;
  let left = STARTS;
  const enter = (line: LocalLine) => {
    left--;
    open?.close();
    open = line;
    void line.closed.then(() => {
      if (open === line) open = undefined;
    });
    serve(line, tools);
  };
  const invitations = Array.from({ length: STARTS }, () => socket.invite(enter));
  return {
    command: process.execPath,
    args: bridgeArgs ?? [fileURLToPath(new URL("./tool-bridge.js", import.meta.url))],
    env: {
      EXPLOROO_SOCKET: invitations[0]?.address ?? "",
      EXPLOROO_TOKENS: invitations.map(({ token }) => token).join(","),
    },
    works: () => left > 0,
    cancel() {
      left = 0;
      for (const invitation of invitations) invitation.cancel();
      open?.close();
    },
  };
}
