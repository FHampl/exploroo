/** Turns the filled-in connector form into the one settings change that adds the tracker. */
import type { DestinationSettings, SettingChange } from "@exploroo/protocol";

type Connector = Extract<DestinationSettings, { kind: "connector" }>;
type SignIn = "none" | "token" | "browser";

export interface ConnectorDraft {
  name: string;
  heldBy: string;
  serverName: string;
  address: string;
  signIn: string;
  tool: string;
  fields: { name: string; text: string }[];
}

/** Settings names are lower case letters, digits and hyphens. */
export function idFrom(name: string): string {
  const plain = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return plain
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function serverOf(address: string, signIn: string): NonNullable<Connector["server"]> {
  if (/^https?:\/\//.test(address)) return { url: address, signIn: signIn as SignIn };
  const [command = "", ...args] = address.split(/\s+/);
  return { command, args };
}

/** Undefined while something needed is missing. Approval always starts switched on. */
export function connectorChange(draft: ConnectorDraft): SettingChange | undefined {
  const id = idFrom(draft.name);
  const fields = Object.fromEntries(
    draft.fields.filter(({ name, text }) => name && text).map(({ name, text }) => [name, { text }]),
  );
  const isAgents = draft.heldBy === "agent";
  const where = isAgents ? draft.serverName : draft.address;
  if (!id || !draft.tool || !where || Object.keys(fields).length === 0) return undefined;
  const connector: Connector = {
    kind: "connector",
    label: draft.name,
    heldBy: isAgents ? "agent" : "exploroo",
    ...(isAgents ? { serverName: where } : { server: serverOf(where, draft.signIn) }),
    tool: draft.tool,
    fields,
    approval: true,
  };
  return { path: ["destinations", id], value: connector as unknown as SettingChange["value"] };
}
