/** Which sites the settings and the session cover. Whether a tab is captured is for the host to say. */
import type { Overview, StateMessage } from "@exploroo/protocol";
import type { PageInfo } from "./link.js";

/** Settings may hold a site as it was typed, such as with a slash at the end. */
const originOf = (site: string): string => (URL.canParse(site) ? new URL(site).origin : site);

export const isAllowed = (overview: Overview, origin: string): boolean =>
  overview.sites.some((site) => originOf(site) === origin);

export const covers = ({ overview }: StateMessage, page: PageInfo): boolean =>
  page.place.origin === overview.origin || isAllowed(overview, page.place.origin);
