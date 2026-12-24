/** Keeps one report file for a session. Each delivery writes it again whole, so it is always complete. */
import { basename, join } from "node:path";
import type { CallOutcome } from "@exploroo/core";
import {
  codeOf,
  isPlainName,
  makeFolder,
  Refusal,
  toProblem,
  writeNew,
  writeWhole,
} from "../platform/index.js";
import { type PlacedPicture, placeFor, placePictures } from "./place.js";

export interface ReportRequest {
  /** From the settings. */
  into: string;
  /** What a relative path starts from: the project folder. */
  folder: string;
  /** Such as `2026-12-24-orders`, without an ending. */
  name: string;
}

export interface Report {
  /** `text` is the whole report so far. A picture that is there already is not written again. */
  write(text: string, pictures?: readonly PlacedPicture[]): Promise<CallOutcome>;
}

/** Takes the first free name, so a report of an earlier session is never replaced. */
async function claimName(folder: string, name: string): Promise<string> {
  if (!isPlainName(`${name}.md`)) throw new Refusal("The report's name is not a file name.");
  await makeFolder(folder);
  for (let number = 1; number <= 1000; number++) {
    const path = join(folder, number === 1 ? `${name}.md` : `${name}-${number}.md`);
    try {
      await writeNew(path, "", { private: false });
      return path;
    } catch (error) {
      if (codeOf(error) !== "EEXIST") throw error;
    }
  }
  throw new Refusal("The reports folder has too many reports with this name.");
}

export function createReport({ into, folder, name }: ReportRequest): Report {
  let file: string | undefined;
  return {
    async write(text, pictures = []) {
      try {
        file ??= await claimName(await placeFor(into, folder), name);
        await placePictures(file, pictures, []);
        await writeWhole(file, `${text.trimEnd()}\n`, { private: false });
        return { status: "done", link: file, says: `Saved in ${basename(file)}` };
      } catch (error) {
        return { status: "refused", problem: toProblem(error, "Writing the report").problem };
      }
    },
  };
}
