/** Which origins the settings cover: the sites you test, and the hosts the hub may talk to. */
import type { Settings } from "@exploroo/protocol";
import { entry } from "./same-json.js";

const API_ORIGINS = {
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com",
  xai: "https://api.x.ai",
} as const;

/** The origin of a web address. Nothing for one with a user name or a backslash, which readers disagree about. */
export function originOf(address: string): string | undefined {
  const found = /^(https?):\/\/([^\s/?#\\@]+)(?=[/?#]|$)/i.exec(address);
  if (!found?.[1] || !found[2]) return undefined;
  const scheme = found[1].toLowerCase();
  const host = found[2].toLowerCase().replace(scheme === "https" ? /:443$/ : /:80$/, "");
  return `${scheme}://${host}`;
}

/** Sites are typed by hand, so a trailing slash or a capital does not matter. A desktop app is named as it is. */
export function siteOrigin(site: string): string {
  return originOf(site) ?? site;
}

/** The chosen AI and every connector the hub holds. Each of them got into the settings by your hand. */
export function outboundOrigins(settings: Settings): Set<string> {
  const origins = new Set<string>();
  const ai = entry(settings.ais, settings.ai);
  if (ai?.via === "api") origins.add(API_ORIGINS[ai.provider]);
  for (const destination of Object.values(settings.destinations)) {
    if (destination.kind !== "connector" || destination.heldBy !== "exploroo") continue;
    const server = destination.server;
    const origin = server && "url" in server ? originOf(server.url) : undefined;
    if (origin) origins.add(origin);
  }
  return origins;
}
