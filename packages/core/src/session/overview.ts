/** What a session uses, for the panel to show and change: labels, sites and health words, and no key or sign-in. */
import type { NaturalVoice, Overview, Settings } from "@exploroo/protocol";
import { mask } from "../context/mask.js";
import { entry } from "../policy/same-json.js";
import type { Health } from "./ports.js";

export interface OverviewFacts {
  settings: Settings;
  origin: string | undefined;
  ai: Health;
  /** Unknown until the AI has started. */
  aiAsksBeforeTools: boolean | undefined;
  destination: Health;
  voice: Health;
  installing: number | undefined;
  natural: NaturalVoice | undefined;
  usedBytes: number;
  settingsFile: string;
}

const LONGEST = 400;

/** Health words come from outside the core. A key that slipped into one is hidden here. */
function safeHealth({ ready, says, fix }: Health): Overview["ai"]["health"] {
  const fixed = fix ? { fix: mask(fix).slice(0, LONGEST) } : {};
  return { ready, says: mask(says).slice(0, LONGEST), ...fixed };
}

const choices = (all: Readonly<Record<string, { label: string }>>) =>
  Object.entries(all).map(([id, { label }]) => ({ id, label }));

/** SEC-4.c: where an agent does not ask before a tool call, the panel must not promise that approval is enforced. */
function approvalOf(settings: Settings, aiAsks: boolean | undefined): Overview["destination"]["approval"] {
  const destination = entry(settings.destinations, settings.destination);
  if (destination?.approval === false) return "off";
  const isOnAgent = destination?.kind === "connector" && destination.heldBy === "agent";
  return isOnAgent && aiAsks === false ? "not-enforced" : "enforced";
}

function trackerOf({ destinations, destination }: Settings): Pick<Overview["destination"], "tracker"> {
  const used = entry(destinations, destination);
  if (used?.kind !== "connector") return {};
  const { tool, fields, page } = used;
  return { tracker: { tool, fields, ...(page && { page }) } };
}

export function overviewOf(facts: OverviewFacts): Overview {
  const { settings, origin, installing, natural } = facts;
  const { ai, ais, destination, destinations, issue } = settings;
  return {
    ...(origin === undefined ? {} : { origin }),
    sites: settings.sites.map((site) => site.origin),
    readValues: settings.sites.filter((site) => site.readValues).map((site) => site.origin),
    mask: settings.privacy.mask,
    ai: { id: ai, label: entry(ais, ai)?.label ?? ai, options: choices(ais), health: safeHealth(facts.ai) },
    destination: {
      id: destination,
      label: entry(destinations, destination)?.label ?? destination,
      options: choices(destinations),
      health: safeHealth(facts.destination),
      approval: approvalOf(settings, facts.aiAsksBeforeTools),
      ...trackerOf(settings),
    },
    voice: {
      language: settings.speech.language,
      health: safeHealth(facts.voice),
      ...(installing === undefined ? {} : { installing }),
      ...(natural && { natural }),
    },
    words: issue.words,
    priority: issue.priority,
    labels: issue.labels,
    disk: { usedBytes: facts.usedBytes, capBytes: settings.storage.capMegabytes * 1_000_000 },
    settingsFile: facts.settingsFile,
  };
}
