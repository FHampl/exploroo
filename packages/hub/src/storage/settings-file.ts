/** The settings file on disk: saved whole or not at all, watched for edits by hand. The core reads and checks it. */
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { inTurn, type Result } from "@exploroo/core";
import {
  makePrivateFolder,
  pathInside,
  Refusal,
  readText,
  realPlace,
  toProblem,
  watchFile,
  writeWhole,
} from "../platform/index.js";

const MAX_BYTES = 2_000_000;
const SCHEMA_NAME = "settings.schema.json";

export interface SettingsFile {
  /** The text of the file, for the core to read. A missing file is an empty object. */
  load(): Promise<Result<string>>;
  /** Refuses when the file was edited by hand since it was last loaded, so no edit is lost. */
  save(content: Record<string, unknown>): Promise<Result<undefined>>;
  /** Calls with the new text after every change made by someone else. Returns a stop. */
  watch(onChange: (loaded: Result<string>) => void): Promise<() => void>;
}

const pretty = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** `schema` is written beside the file, so an editor can complete and check it. */
export function openSettingsFile(file: string, schema: Record<string, unknown>): SettingsFile {
  const next = inTurn();
  let seen: string | undefined;
  let onEdit: ((loaded: Result<string>) => void) | undefined;

  const load = async (): Promise<Result<string>> => {
    try {
      seen = await readText(file, MAX_BYTES);
      return { ok: true, value: seen ?? "{}" };
    } catch (error) {
      return toProblem(error, "Reading the settings");
    }
  };
  const look = async () => {
    const before = seen;
    const loaded = await load();
    // A file that cannot be read now is told too, because `seen` cannot say it.
    if (seen !== before || !loaded.ok) onEdit?.(loaded);
  };
  const save = async (content: Record<string, unknown>): Promise<Result<undefined>> => {
    try {
      if ((await readText(file, MAX_BYTES)) !== seen) {
        // The watch can miss an edit. Read after this answer, so the change is taken back on what it was made on.
        if (onEdit) void next(look);
        throw new Refusal("The settings file was edited meanwhile, so nothing was changed.", "Try again.");
      }
      const text = pretty({ $schema: `./${SCHEMA_NAME}`, ...content });
      await writeWhole(join(dirname(file), SCHEMA_NAME), pretty(schema));
      // People keep this file in a dotfiles folder and link to it. The link stays.
      await writeWhole(await realPlace(file), text);
      seen = text;
      return { ok: true, value: undefined };
    } catch (error) {
      return toProblem(error, "Saving the settings");
    }
  };
  return {
    load: () => next(load),
    save: (content) => next(() => save(content)),
    async watch(onChange) {
      await makePrivateFolder(dirname(file));
      onEdit = onChange;
      return watchFile(file, () => void next(look));
    },
  };
}

export interface FoundProject {
  /** The folder that would have to be trusted, with links followed. */
  folder: string;
  /** Unchecked. The core decides what of it counts, and only for a trusted folder. */
  text: string;
}

/** Looks for `.exploroo/settings.json` from a folder upwards, up to the repository or the home folder. */
export async function findProjectSettings(from: string): Promise<Result<FoundProject | undefined>> {
  try {
    for (let folder = resolve(from); folder !== homedir(); folder = dirname(folder)) {
      const text = await readText(await pathInside(folder, ".exploroo/settings.json"), MAX_BYTES);
      if (text !== undefined) return { ok: true, value: { folder: await realPlace(folder), text } };
      // In a linked work tree `.git` is a file, and reading below it fails. That is a repository too.
      const head = await readText(join(folder, ".git", "HEAD"), 10_000).catch(() => "");
      if (head !== undefined || dirname(folder) === folder) break;
    }
    return { ok: true, value: undefined };
  } catch (error) {
    return toProblem(error, "Reading the project settings");
  }
}
