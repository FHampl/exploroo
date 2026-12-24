/** Turns the raw content of a settings file into settings, or says in plain words where the mistake is. */
import { Settings } from "@exploroo/protocol";
import type { z } from "zod";
import { copyJson, entry, isRecord, type JsonObject } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import { BUILT_IN_AIS, BUILT_IN_DESTINATIONS } from "./built-in.js";
import { isPolluting } from "./schema.js";

function withBuiltIns(settings: Settings): Settings {
  return {
    ...settings,
    ais: { ...copyJson(BUILT_IN_AIS), ...settings.ais },
    destinations: { ...copyJson(BUILT_IN_DESTINATIONS), ...settings.destinations },
  };
}

export function defaultSettings(): Settings {
  return withBuiltIns(Settings.parse({}));
}

/** Names the path of each mistake, never the value, which could be a secret in the wrong place. */
export function explain(error: z.ZodError): string {
  const lines = error.issues.slice(0, 3).map((issue) => {
    const path = issue.path.map(String).join(".") || "the file";
    if (issue.code === "unrecognized_keys")
      return `${path}: there is no setting called ${issue.keys.join(", ")}`;
    return `${path}: ${issue.message.charAt(0).toLowerCase()}${issue.message.slice(1)}`;
  });
  return `${lines.join(". ")}.`;
}

/** Finds a name that could reach an object's prototype, before any parser drops it silently. */
export function pollutedPath(value: unknown, path: string[] = []): string[] | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  for (const [name, inner] of Object.entries(value)) {
    const found = isPolluting(name) ? [...path, name] : pollutedPath(inner, [...path, name]);
    if (found) return found;
  }
  return undefined;
}

/** What the schema cannot see: names that point at nothing, connectors nobody can reach. */
function looseEnd(settings: Settings): string | undefined {
  if (!entry(settings.ais, settings.ai)) return `ai: there is no AI called ${settings.ai}.`;
  if (!entry(settings.destinations, settings.destination)) {
    return `destination: there is no destination called ${settings.destination}.`;
  }
  for (const [name, destination] of Object.entries(settings.destinations)) {
    if (destination.kind !== "connector") continue;
    if (destination.heldBy === "agent" && !destination.serverName) {
      return `destinations.${name}.serverName: say what your agent calls this connector.`;
    }
    if (destination.heldBy === "exploroo" && !destination.server) {
      return `destinations.${name}.server: say how to start or reach this connector.`;
    }
  }
  return undefined;
}

export function parseJson(raw: unknown): Result<JsonObject> {
  try {
    const value: unknown = typeof raw === "string" ? JSON.parse(raw) : copyJson(raw);
    if (isRecord(value)) return { ok: true, value };
    return { ok: false, problem: "the file: expected an object in curly brackets." };
  } catch {
    return {
      ok: false,
      problem: "the file: this is not valid JSON. Look for a missing comma, quote or bracket.",
    };
  }
}

export function readSettings(raw: JsonObject): Result<Settings> {
  const polluted = pollutedPath(raw);
  if (polluted) return { ok: false, problem: `${polluted.join(".")}: this name is not allowed.` };
  const { $schema: _forEditors, ...content } = raw;
  const parsed = Settings.safeParse(content);
  if (!parsed.success) return { ok: false, problem: explain(parsed.error) };
  const settings = withBuiltIns(parsed.data);
  const problem = looseEnd(settings);
  return problem ? { ok: false, problem } : { ok: true, value: settings };
}
