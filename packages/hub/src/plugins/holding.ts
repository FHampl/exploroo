/** Keeps AI-written code apart until the person approves it, and refuses code that changed afterwards. */
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Result } from "@exploroo/core";
import {
  isLink,
  makePrivateFolder,
  Refusal,
  readText,
  realPlace,
  remove,
  toProblem,
  writeWhole,
} from "../platform/index.js";

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const FINGERPRINT = /^[0-9a-f]{64}$/;
const MAX_CODE = 1_000_000;

export const fingerprintOf = (code: string) => createHash("sha256").update(code, "utf8").digest("hex");

export interface PluginStore {
  /** Puts code aside. Nothing runs. Gives the fingerprint that the approval must name. */
  hold(id: string, code: string): Promise<Result<string>>;
  /** Only after the person approved exactly this fingerprint. */
  install(id: string, fingerprint: string): Promise<Result<undefined>>;
  /** The person said no. */
  discard(id: string, fingerprint: string): Promise<void>;
  uninstall(id: string): Promise<void>;
  /** The file to run, only while its code is still what was approved. */
  approvedFile(id: string, fingerprint: string): Promise<Result<{ folder: string; file: string }>>;
}

export function createPluginStore(folder: string): PluginStore {
  const checkedId = (id: string) => {
    if (!ID.test(id)) throw new Refusal("The plug-in's name is not valid.");
    return id;
  };
  const heldFile = (id: string, fingerprint: string) => {
    if (!FINGERPRINT.test(fingerprint)) throw new Refusal("The plug-in's fingerprint is not valid.");
    return join(folder, "held", checkedId(id), `${fingerprint}.txt`);
  };
  const home = (id: string) => join(folder, "installed", checkedId(id));

  /** Read once, and only what was read is passed on. */
  const approvedCode = async (file: string, fingerprint: string): Promise<string> => {
    const code = await readText(file, MAX_CODE);
    if (code === undefined) throw new Refusal("The plug-in's code is missing.", "Ask for the plug-in again.");
    if (fingerprintOf(code) !== fingerprint) {
      throw new Refusal(
        "The plug-in's code changed after you approved it, so it does not run.",
        "Review it again.",
      );
    }
    return code;
  };
  const attempt = async <T>(doing: string, work: () => Promise<T>): Promise<Result<T>> => {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      return toProblem(error, doing);
    }
  };
  return {
    hold: (id, code) =>
      attempt("Putting the plug-in aside", async () => {
        const fingerprint = fingerprintOf(code);
        await writeWhole(heldFile(id, fingerprint), code);
        return fingerprint;
      }),
    install: (id, fingerprint) =>
      attempt("Installing the plug-in", async () => {
        const held = heldFile(id, fingerprint);
        const code = await approvedCode(held, fingerprint);
        await makePrivateFolder(home(id));
        await writeWhole(join(home(id), "plugin.mjs"), code);
        await remove(held);
        return undefined;
      }),
    discard: (id, fingerprint) => remove(heldFile(id, fingerprint)),
    uninstall: (id) => remove(home(id)),
    approvedFile: (id, fingerprint) =>
      attempt("Reading the plug-in", async () => {
        const place = await realPlace(home(id));
        const file = join(place, "plugin.mjs");
        if (await isLink(file)) {
          throw new Refusal(
            "The plug-in's file is a link, so it does not run.",
            "Ask for the plug-in again.",
          );
        }
        await approvedCode(file, fingerprint);
        return { folder: place, file };
      }),
  };
}
