/** Holds the settings in force: your file, a trusted project on top, and every edit made by hand. */

import { join } from "node:path";
import { type Clock, jsonSchema, PolicyGate, type Result, SettingsBook } from "@exploroo/core";
import { type Paths, readText, toProblem, writeWhole } from "../platform/index.js";
import { findProjectSettings, openSettingsFile, type SettingsFile } from "../storage/index.js";
import { linkedFolder } from "./project-folder.js";

export interface SettingsInForce {
  book: SettingsBook;
  gate: PolicyGate;
  save: SettingsFile["save"];
  /** What is wrong with the settings now, in words for the person. */
  problems(): string[];
  /** Calls after an edit by hand. Returns a stop. */
  watch(onChange: () => void): Promise<() => void>;
}

const wordsOf = (result: Result<unknown>) =>
  result.ok ? undefined : [result.problem, result.fix].filter(Boolean).join(" ");

const notTrusted = (folder: string) =>
  `The project in ${folder} has its own settings. They are not used until you add this folder to trustedFolders in your settings.`;

const MAX_BYTES = 2_000_000;

/** Only the hub keeps them. A command reads them and writes nothing nobody asked for. */
export interface HowToHold {
  keepsLastGood: boolean;
}

export async function settingsInForce(
  { settingsFile, data }: Pick<Paths, "settingsFile" | "data">,
  clock: Clock,
  { keepsLastGood }: HowToHold = { keepsLastGood: false },
): Promise<SettingsInForce> {
  const lastGood = join(data, "last-good-settings.json");
  const gate = new PolicyGate({ settings: () => book.current });
  const book: SettingsBook = new SettingsBook({ gate, clock });
  const file = openSettingsFile(settingsFile, jsonSchema());
  let own: string | undefined;
  let project: string | undefined;
  let unkept: string | undefined;

  /** For the next start, when the file may have a mistake. Without it that start knows no masks and no sites. */
  const keep = async () => {
    if (!keepsLastGood) return;
    try {
      await writeWhole(lastGood, JSON.stringify(book.file));
      unkept = undefined;
    } catch (error) {
      unkept = wordsOf(toProblem(error, "Keeping a copy of your settings"));
    }
  };
  const take = async (loaded: Result<string>) => {
    const taken = loaded.ok ? book.load(loaded.value) : loaded;
    own = wordsOf(taken);
    if (taken.ok) await keep();
  };
  const lookForProject = async () => {
    const folder = linkedFolder(book.current);
    const found = folder ? await findProjectSettings(folder) : undefined;
    if (!found?.ok || !found.value) {
      // An empty one takes the place of the last.
      book.loadProject("", "{}");
      project = found && wordsOf(found);
      return;
    }
    const loaded = book.loadProject(found.value.folder, found.value.text);
    project = loaded.ok && !loaded.value.trusted ? notTrusted(found.value.folder) : wordsOf(loaded);
  };

  const before = await readText(lastGood, MAX_BYTES).catch(() => undefined);
  if (before !== undefined) book.load(before);
  await take(await file.load());
  await lookForProject();
  return {
    book,
    gate,
    async save(content) {
      const saved = await file.save(content);
      if (saved.ok) await keep();
      return saved;
    },
    problems: () => [own, project, unkept].filter((one) => one !== undefined),
    watch: (onChange) =>
      file.watch(async (loaded) => {
        await take(loaded);
        await lookForProject();
        onChange();
      }),
  };
}
