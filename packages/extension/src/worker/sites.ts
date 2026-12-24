/** Which sites a session covers, and the content scripts registered for exactly those. */
import { PAGE_FILES } from "../wire/rules.js";

const LAYER = "layer";
const ERRORS = "errors";

/** The origin of a web address, or nothing for browser pages, files and broken text. */
export function originOf(address: string | undefined): string | undefined {
  const url = address === undefined ? null : URL.parse(address);
  return url && /^https?:$/.test(url.protocol) ? url.origin : undefined;
}

export const patternFor = (origin: string) => `${origin}/*`;

/** The settings may name a site the browser never gave us, and the browser one the settings no longer name. */
export async function allowedOf(wanted: readonly string[]): Promise<string[]> {
  const origins = [...new Set(wanted.flatMap((site) => originOf(site) ?? []))];
  const isAllowed = await Promise.all(
    origins.map((origin) => chrome.permissions.contains({ origins: [patternFor(origin)] })),
  );
  return origins.filter((_, index) => isAllowed[index]);
}

interface Script {
  matches: string[];
  js: string[];
  world: "ISOLATED" | "MAIN";
  persistAcrossSessions: boolean;
}

const EVERY_FRAME = { allFrames: true, matchOriginAsFallback: true, runAt: "document_start" } as const;

async function setScript(id: string, script: Script): Promise<void> {
  const [present] = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  const isSame = [...(present?.matches ?? [])].sort().join() === [...script.matches].sort().join();
  if (isSame) return;
  if (present) await chrome.scripting.unregisterContentScripts({ ids: [id] });
  if (script.matches.length > 0)
    await chrome.scripting.registerContentScripts([{ id, ...EVERY_FRAME, ...script }]);
}

let last: Promise<void> = Promise.resolve();

/**
 * The layer stays registered for allowed sites and sleeps while no session is on, so that no page script comes before
 * it (decision 5). The script in the page's own world is there during a session only.
 */
export function registerFor(sites: readonly string[], isOn: boolean): Promise<void> {
  const matches = sites.map(patternFor);
  // One after the other, or two changes at once would register the same id twice.
  last = last
    .catch(() => undefined)
    .then(async () => {
      await setScript(LAYER, {
        matches,
        js: [PAGE_FILES.layer],
        world: "ISOLATED",
        persistAcrossSessions: true,
      });
      await setScript(ERRORS, {
        matches: isOn ? matches : [],
        js: [PAGE_FILES.errors],
        world: "MAIN",
        persistAcrossSessions: false,
      });
    });
  return last;
}
