/** Lays a project's settings over your own. A project can only make things tighter, never wider. */
import { Settings } from "@exploroo/protocol";
import { z } from "zod";
import { siteOrigin } from "../policy/origins.js";
import { entry, isRecord } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import { explain, parseJson } from "./read.js";

const issue = Settings.shape.issue.unwrap().shape;

/** The part of the settings a project file may state. Anything else in it is ignored and named. */
const ProjectSettings = z.object({
  sites: z.array(z.strictObject({ origin: z.string(), readValues: z.boolean().default(true) })).optional(),
  destinations: z.record(z.string(), z.object({ approval: z.boolean().optional() })).optional(),
  issue: z
    .object({
      words: issue.words.unwrap().partial(),
      priority: issue.priority.unwrap().partial(),
      labels: issue.labels.unwrap().partial(),
      template: issue.template,
      habits: issue.habits,
    })
    .partial()
    .optional(),
  privacy: z
    .object({ mask: z.array(z.string().max(300)).max(50) })
    .partial()
    .optional(),
  storage: z
    .object({ capMegabytes: z.number().int().min(10) })
    .partial()
    .optional(),
});
export type ProjectSettings = z.infer<typeof ProjectSettings>;

export interface ProjectFile {
  settings: ProjectSettings;
  /** Paths in the file that a project cannot set. */
  ignored: string[];
}

const TAKEN: Readonly<Record<string, readonly string[] | true>> = {
  $schema: true,
  version: true,
  sites: true,
  destinations: true,
  issue: ["words", "priority", "labels", "template", "habits"],
  privacy: ["mask"],
  storage: ["capMegabytes"],
};

function ignoredPaths(raw: Record<string, unknown>): string[] {
  return Object.entries(raw).flatMap(([name, value]) => {
    const taken = entry(TAKEN, name);
    if (!taken) return [name];
    if (name === "destinations" && isRecord(value)) return ignoredInDestinations(value);
    if (taken === true || !isRecord(value)) return [];
    return Object.keys(value)
      .filter((inner) => !taken.includes(inner))
      .map((inner) => `${name}.${inner}`);
  });
}

function ignoredInDestinations(destinations: Record<string, unknown>): string[] {
  return Object.entries(destinations).flatMap(([id, value]) =>
    isRecord(value)
      ? Object.keys(value)
          .filter((name) => name !== "approval" || value.approval !== true)
          .map((name) => `destinations.${id}.${name}`)
      : [],
  );
}

export function readProject(raw: unknown): Result<ProjectFile> {
  const json = parseJson(raw);
  if (!json.ok) return json;
  const parsed = ProjectSettings.safeParse(json.value);
  if (!parsed.success) return { ok: false, problem: explain(parsed.error) };
  return { ok: true, value: { settings: parsed.data, ignored: ignoredPaths(json.value) } };
}

function narrowSites(own: Settings["sites"], project: ProjectSettings["sites"]): Settings["sites"] {
  if (!project) return own;
  return own.flatMap((site) => {
    const kept = project.find((other) => siteOrigin(other.origin) === siteOrigin(site.origin));
    return kept ? [{ ...site, readValues: site.readValues && kept.readValues }] : [];
  });
}

function narrowDestinations(
  own: Settings["destinations"],
  project: ProjectSettings["destinations"] = {},
): Settings["destinations"] {
  return Object.fromEntries(
    Object.entries(own).map(([id, destination]) => [
      id,
      { ...destination, approval: destination.approval || entry(project, id)?.approval === true },
    ]),
  );
}

/** Lays stated values over your own, key by key. */
function over<T extends object>(own: T, stated: { [K in keyof T]?: T[K] | undefined } | undefined): T {
  const given = Object.entries(stated ?? {}).filter(([, value]) => value !== undefined);
  return { ...own, ...Object.fromEntries(given) };
}

function layIssue(own: Settings["issue"], project: ProjectSettings["issue"]): Settings["issue"] {
  if (!project) return own;
  return {
    ...own,
    words: over(own.words, project.words),
    priority: over(own.priority, project.priority),
    labels: over(own.labels, project.labels),
    ...(project.template === undefined ? {} : { template: project.template }),
    habits: [...new Set([...own.habits, ...(project.habits ?? [])])],
  };
}

/** Your settings unchanged until you trust the project's folder. */
export function narrow(own: Settings, project: ProjectSettings | undefined, trusted: boolean): Settings {
  if (!project || trusted !== true) return own;
  return {
    ...own,
    sites: narrowSites(own.sites, project.sites),
    destinations: narrowDestinations(own.destinations, project.destinations),
    issue: layIssue(own.issue, project.issue),
    privacy: { mask: [...new Set([...own.privacy.mask, ...(project.privacy?.mask ?? [])])] },
    storage: {
      capMegabytes: Math.min(
        own.storage.capMegabytes,
        project.storage?.capMegabytes ?? Number.POSITIVE_INFINITY,
      ),
    },
  };
}
