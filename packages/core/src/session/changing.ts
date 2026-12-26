/** Says if a logged issue can be changed from here with the settings of now, and if not, why. */
import type { Changing, ConnectorSettings, DestinationSettings, Draft } from "@exploroo/protocol";
import { issueFor } from "../delivery/change-tool.js";
import { sameJson } from "../policy/same-json.js";
import { type Sent, whoseIs } from "./sent-as.js";
import { SAYS } from "./words.js";

export interface Known {
  /** What the issue became where it went. */
  sent: Sent | undefined;
  destination: DestinationSettings | undefined;
  isInReport: boolean;
  /** Why this tracker cannot change an issue, once that was looked up. */
  cannot(connector: ConnectorSettings): string | undefined;
}

const YES: Changing = { can: "yes" };
const no = (why: string): Changing => ({ can: "no", why });
/** The label and the approval switch say nothing of where the issue is. */
const bare = (destination: DestinationSettings) => ({ ...destination, label: "", approval: true });

function atTracker(
  { issue, whose }: Extract<Sent, { kind: "connector" }>,
  connector: ConnectorSettings,
  { label, cannot }: Pick<Known, "cannot"> & { label: string },
): Changing {
  if (whose !== whoseIs(connector)) return no(SAYS.change.otherPlace(label));
  if (Object.keys(issue).length === 0) return no(SAYS.change.unnamed(label));
  if (connector.changes)
    return issueFor(connector.changes.issue, issue) === undefined ? no(SAYS.change.unnamed(label)) : YES;
  const why = cannot(connector);
  return why === undefined ? { can: "ask" } : no(why);
}

export function changingOf({ destination: { label } }: Draft, known: Known): Changing {
  const { sent, destination, isInReport, cannot } = known;
  if (!sent) return no(SAYS.change.gone);
  if (sent.kind === "plugin") return no(SAYS.change.plugin);
  if (sent.kind === "connector" && destination?.kind === "connector")
    return atTracker(sent, destination, { label, cannot });
  if (sent.kind === "report" && destination?.kind === "report")
    return isInReport ? YES : no(SAYS.change.report);
  const isSame = sent.kind === "file" && destination && sameJson(bare(sent.destination), bare(destination));
  return isSame ? YES : no(SAYS.change.otherPlace(label));
}
