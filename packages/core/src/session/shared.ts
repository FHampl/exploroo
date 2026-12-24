/** What every part of the engine has at hand. */
import type { FromHub, Settings } from "@exploroo/protocol";
import type { Conversation } from "./conversation.js";
import type { Guard } from "./guard.js";
import type { EnginePorts, SessionLog } from "./ports.js";

export interface Shared {
  /** The outside, as it was handed in. Call it through `guard`, `send` and `log`. */
  ports: EnginePorts;
  guard: Guard;
  talk: Conversation;
  /** To the surface. A surface that cannot be reached stops nothing. */
  send(message: FromHub): void;
  /** Never throws. */
  log: SessionLog;
  /** The settings in force now. */
  settings(): Settings;
  /** Something the state shows has changed. */
  touch(): void;
}
