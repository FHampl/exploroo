/** What the gate asks about uploading a picture: is the step the right one, and may the file go to that address. */
import type { ConnectorSettings } from "@exploroo/protocol";
import type { ConnectorCall } from "../ports.js";
import { originOf } from "./origins.js";
import { entry } from "./same-json.js";

/** Does the call name exactly this issue in that field? */
export function namesIssue({ fields }: ConnectorCall, field: string | undefined, issue: string): boolean {
  const named = field === undefined ? undefined : entry(fields, field);
  return (typeof named === "string" || typeof named === "number") && String(named) === issue;
}

/** A tool of the upload, and for the one that attaches the file, only at the issue that was logged. */
export function isUploadStep(call: ConnectorCall, connector: ConnectorSettings, issue: string): boolean {
  const { pictures } = connector;
  // The tool that makes an issue is never one of them, whoever wrote the settings.
  const others = [connector.tool, connector.changes?.tool];
  if (!pictures || others.includes(call.tool) || pictures.start.tool === pictures.finish.tool) return false;
  if (call.tool === pictures.start.tool) return true;
  return call.tool === pictures.finish.tool && namesIssue(call, pictures.finish.issue, issue);
}

const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
/** A name with a dot whose last part is a word. A number in any notation, `[::1]` and `localhost` are none. */
const PUBLIC = /^https:\/\/([a-z0-9_-]+\.)+[a-z][a-z0-9-]*(:\d+)?$/;
const INSIDE = /\.(local|localhost|localdomain|internal|intranet|lan|home|corp|private|arpa)(:\d+)?$/;

/** Only a tracker with an address on this computer may take a file here. A program may stand for one that is far away. */
function isHere({ heldBy, server }: ConnectorSettings): boolean {
  return (
    heldBy === "exploroo" &&
    server !== undefined &&
    "url" in server &&
    LOOPBACK.test(originOf(server.url) ?? "")
  );
}

export function mayTakeFile(address: string, connector: ConnectorSettings): boolean {
  const origin = originOf(address);
  if (origin === undefined) return false;
  if (LOOPBACK.test(origin)) return isHere(connector);
  return PUBLIC.test(origin) && !INSIDE.test(origin);
}
