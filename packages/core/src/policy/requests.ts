/** Everything that can ask the policy gate, as one closed list. */
import type { SettingChange } from "@exploroo/protocol";
import type { ApprovalRecord } from "../delivery/approvals.js";

export type Author = "person" | "ai";

export type GateRequest =
  /** An agent asks before it runs one of its tools. The adapter splits the full name into server and tool. */
  | { kind: "agent-tool"; server: string; tool: string; fields: unknown }
  /** The hub itself is about to call a connector's tool. */
  | { kind: "connector-call"; destinationId: string; tool: string; fields: unknown }
  /** A delivery to a file or a report. Paths are written as in the settings, before they are resolved. */
  | { kind: "file-write"; approval: ApprovalRecord; paths: readonly string[] }
  /** One picture of a logged issue, to the address that its tracker gave for it. */
  | { kind: "picture-upload"; approval: ApprovalRecord; address: string }
  /** "person" only for a click or a key press in the panel, or the answer to an approval card. */
  | { kind: "settings-change"; by: Author; changes: readonly SettingChange[] }
  /** `approval` is for the tool that delivers an issue. Without one, that tool does not run. */
  | {
      kind: "plugin-call";
      pluginId: string;
      fingerprint: string;
      tool: string;
      hands: readonly string[];
      approval?: ApprovalRecord;
    }
  | { kind: "plugin-install"; by: Author; pluginId: string }
  /** `origin` as in `new URL(address).origin`. */
  | { kind: "outbound"; origin: string }
  | { kind: "capture"; origin: string; sessionOn: boolean };

export interface Verdict {
  verdict: "allow" | "ask" | "deny";
  /** One sentence for the person or the log. Holds no field values. */
  why: string;
}

/** The opening for one approved connector call. */
export interface Hook {
  readonly used: boolean;
  close(): void;
}
