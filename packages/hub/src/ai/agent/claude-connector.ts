/** Finds the one connector the person added to Claude Code for the linked folder. Reads only, and never hands on the project's. */
import { basename, dirname, join, resolve } from "node:path";
import { z } from "zod";
import { here, Refusal, readText, realPlace } from "../../platform/index.js";

/** Claude Code writes a connector's name into its tool names with everything unusual replaced. */
export const inToolNames = (server: string) => server.replace(/[^A-Za-z0-9_-]/g, "_");

const SETTINGS_BYTES = 64_000_000;
const SMALL_BYTES = 1_000_000;

const Servers = z.record(z.string(), z.unknown()).catch({});
const Folder = z.object({ mcpServers: Servers }).catch({ mcpServers: {} });
/** What a person wrote: for every folder, and for one folder. */
const Own = z.object({ mcpServers: Servers, projects: z.record(z.string(), Folder).catch({}) });
const Entry = z.record(z.string(), z.unknown());

/** Under its own name, because Claude Code keeps the sign-in of a connector under its name and its exact entry. */
export type OwnConnector = Record<string, z.infer<typeof Entry>>;

/** `undefined` when Claude Code finds the connector by itself, or nobody knows it. */
export async function ownConnector(
  wanted: string,
  folder: string,
  env: Record<string, string>,
): Promise<OwnConnector | undefined> {
  const [own, places] = await Promise.all([ownSettings(env), placesOf(folder)]);
  for (const place of places) {
    const servers = own.projects[asKey(place)]?.mcpServers ?? {};
    const name = nameIn(servers, wanted);
    const entry = name === undefined ? undefined : Entry.safeParse(servers[name]).data;
    if (name !== undefined && entry) return { [name]: entry };
  }
  if (nameIn(own.mcpServers, wanted) !== undefined) return undefined;
  for (const place of places) {
    if (nameIn(await projectServers(place), wanted) === undefined) continue;
    throw new Refusal(
      `The connector ${wanted} comes from the project's own .mcp.json, and Exploroo uses only connectors that you added yourself.`,
      "If you trust it, add it as your own: run `claude mcp add` with the same name in the linked folder, then try again.",
    );
  }
  return undefined;
}

export interface AddedConnector {
  name: string;
  /** Left out when it was added for every folder. */
  folder?: string;
}

/** Every connector the person added, by name only. The same one in several folders is listed once. */
export async function addedConnectors(env: Record<string, string>): Promise<AddedConnector[]> {
  const own = await ownSettings(env);
  const found = new Map<string, AddedConnector>();
  const add = (servers: Record<string, unknown>, folder?: string) => {
    for (const [name, entry] of Object.entries(servers)) {
      const key = JSON.stringify([name, entry]);
      if (!found.has(key)) found.set(key, { name, ...(folder === undefined ? {} : { folder }) });
    }
  };
  add(own.mcpServers);
  for (const [folder, { mcpServers }] of Object.entries(own.projects)) add(mcpServers, folder);
  return [...found.values()];
}

/** For a look, which loads none of the person's settings: also the connectors that were added for every folder. */
export async function anyOwnConnector(
  wanted: string,
  folder: string,
  env: Record<string, string>,
): Promise<OwnConnector | undefined> {
  const forFolder = await ownConnector(wanted, folder, env);
  if (forFolder) return forFolder;
  const { mcpServers } = await ownSettings(env);
  const name = nameIn(mcpServers, wanted);
  const entry = name === undefined ? undefined : Entry.safeParse(mcpServers[name]).data;
  return name !== undefined && entry ? { [name]: entry } : undefined;
}

/** The exact name first, then the form that tool names have. */
function nameIn(servers: Record<string, unknown>, wanted: string): string | undefined {
  if (Object.hasOwn(servers, wanted)) return wanted;
  return Object.keys(servers).find((name) => inToolNames(name) === inToolNames(wanted));
}

/** It can hold keys, so nothing of it may get into an error. */
async function ownSettings(env: Record<string, string>): Promise<z.infer<typeof Own>> {
  const text = await readText(join(env.CLAUDE_CONFIG_DIR ?? here().home, ".claude.json"), SETTINGS_BYTES);
  const own = Own.safeParse(asJson(text ?? "{}"));
  if (own.success) return own.data;
  throw new Refusal(
    "The settings file of Claude Code cannot be read.",
    "Run `claude doctor` in a terminal, then try again.",
  );
}

/** Only for its names. A project's file that is broken brings no connector. */
async function projectServers(place: string): Promise<Record<string, unknown>> {
  const text = await readText(join(place, ".mcp.json"), SMALL_BYTES).catch(() => undefined);
  return Folder.parse(asJson(text ?? "{}")).mcpServers;
}

function asJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // The error would quote the text.
    return undefined;
  }
}

/** Claude Code writes folders with forward slashes on every system. */
const asKey = (place: string) => (here().system === "windows" ? place.replaceAll("\\", "/") : place);

/** Claude Code keeps a repository's connectors under its top folder, also for its worktrees. */
async function placesOf(folder: string): Promise<string[]> {
  const real = await realPlace(folder);
  const top = await repositoryOf(real);
  return top === undefined || top === real ? [real] : [top, real];
}

async function repositoryOf(folder: string): Promise<string | undefined> {
  for (let at = folder; ; at = dirname(at)) {
    // A folder cannot be read as text, and is what a repository normally has.
    const git = await readText(join(at, ".git"), SMALL_BYTES).catch(() => "folder");
    if (git !== undefined) return (await mainOf(at, git)) ?? at;
    if (dirname(at) === at) return undefined;
  }
}

/** A worktree has a small file in place of the `.git` folder, which leads to the main repository. */
async function mainOf(worktree: string, git: string): Promise<string | undefined> {
  const own = /^gitdir: (.+)/.exec(git)?.[1]?.trim();
  if (!own) return undefined;
  const common = await readText(resolve(worktree, own, "commondir"), SMALL_BYTES).catch(() => undefined);
  if (!common) return undefined;
  const shared = resolve(worktree, own, common.trim());
  return basename(shared) === ".git" ? dirname(shared) : undefined;
}
