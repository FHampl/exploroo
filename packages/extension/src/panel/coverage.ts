/** Which pages the session covers. On any other page nothing is captured, and the panel says so. */
import type { Overview, StateMessage } from "@exploroo/protocol";
import type { PageInfo } from "./link.js";

/** Settings may hold a site as it was typed, such as with a slash at the end. */
const originOf = (site: string): string => (URL.canParse(site) ? new URL(site).origin : site);

export const isAllowed = (overview: Overview, origin: string): boolean =>
  overview.sites.some((site) => originOf(site) === origin);

export const covers = ({ overview }: StateMessage, page: PageInfo): boolean =>
  page.place.origin === overview.origin || isAllowed(overview, page.place.origin);

/** A session is on, and the tab in front shows something that is not in it. */
export function isElsewhere(state: StateMessage | undefined, page: PageInfo | undefined): boolean {
  if (!state || state.state === "off") return false;
  return !page || !covers(state, page);
}
