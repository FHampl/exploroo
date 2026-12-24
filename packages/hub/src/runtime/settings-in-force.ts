/** Holds the settings in force: your file, a trusted project on top, and every edit made by hand. */
import { type Clock, jsonSchema, PolicyGate, type Result, SettingsBook } from "@exploroo/core";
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

export async function settingsInForce(settingsFile: string, clock: Clock): Promise<SettingsInForce> {
  const gate = new PolicyGate({ settings: () => book.current });
  const book: SettingsBook = new SettingsBook({ gate, clock });
  const file = openSettingsFile(settingsFile, jsonSchema());
  let own: string | undefined;
  let project: string | undefined;

  const take = (loaded: Result<string>) => {
    own = wordsOf(loaded.ok ? book.load(loaded.value) : loaded);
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

  take(await file.load());
  await lookForProject();
  return {
    book,
    gate,
    save: file.save,
    problems: () => [own, project].filter((one) => one !== undefined),
    watch: (onChange) =>
      file.watch(async (loaded) => {
        take(loaded);
        await lookForProject();
        onChange();
      }),
  };
}
