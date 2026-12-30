/** What a logged issue became where it went, which is what a later change of it needs to know. */
import type { ConnectorSettings, DestinationSettings } from "@exploroo/protocol";
import type { ApprovalRecord } from "../delivery/approvals.js";
import type { IssueNames } from "../ports.js";

/** `whose` is the connector the issue was made at. Its names mean nothing at another one. */
export type Sent =
  | { kind: "file"; destination: Extract<DestinationSettings, { kind: "file" }>; text: string }
  | { kind: "report" }
  | { kind: "plugin" }
  | {
      kind: "connector";
      whose: string;
      issue: IssueNames;
      /** How pictures follow, when the approval covered that, and who gave it. */
      pictures?: ConnectorSettings["pictures"];
      by: ApprovalRecord["by"];
    };

/** Which connector this is, whatever it is called and however its fields are filled. */
export const whoseIs = ({ heldBy, server, serverName, folder }: ConnectorSettings) =>
  JSON.stringify([heldBy, server, serverName, folder]);
