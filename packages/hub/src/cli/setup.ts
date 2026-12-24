/** `exploroo setup`: shows what it will write, asks, writes it, and says what else is needed. */
import { chmod } from "node:fs/promises";
import { makePrivateFolder, Refusal, writeWhole } from "../platform/index.js";
import { inOneLine } from "./checks.js";
import type { Launch } from "./launcher.js";
import { isTemporary, lastingNode, relayProgram } from "./programs.js";
import { changeRegistry } from "./registry.js";
import { chooseAi, offerVoice } from "./setup-extras.js";
import { planSetup, type SetupPlan } from "./setup-plan.js";
import type { Around } from "./surroundings.js";

export interface SetupOptions {
  yes: boolean;
  profile?: string | undefined;
}

const indented = (text: string) =>
  text
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => `    ${line}`)
    .join("\n");

function show({ launcher, manifests, registry }: SetupPlan, { terminal }: Around): void {
  terminal.say("This lets your browser start Exploroo. It writes these files and nothing else.\n");
  terminal.say(`${launcher.what}:\n  ${launcher.path}\n${indented(launcher.text)}\n`);
  for (const { what, path } of manifests) terminal.say(`Lets ${what} start it:\n  ${path}`);
  terminal.say(`${indented(manifests[0]?.text ?? "")}\n`);
  if (registry.length === 0) return;
  terminal.say("And these registry entries of your account:");
  for (const { args } of registry) terminal.say(`  reg ${args.join(" ")}`);
  terminal.say();
}

async function write({ launcher, manifests, registry }: SetupPlan, { paths, where }: Around): Promise<void> {
  await makePrivateFolder(paths.data);
  await writeWhole(launcher.path, launcher.text);
  if (where.system !== "windows") await chmod(launcher.path, 0o700);
  for (const { path, text } of manifests) await writeWhole(path, text, { private: false });
  // The registry has no folder to move elsewhere, so a try-out leaves it alone.
  if (!where.env.EXPLOROO_HOME) for (const command of registry) await changeRegistry(command);
}

export async function setup(around: Around, { yes, profile }: SetupOptions): Promise<number> {
  const { terminal, where, paths } = around;
  const relay = relayProgram();
  if (isTemporary(relay)) {
    throw new Refusal(
      "Exploroo runs from a temporary folder here, and your browser could not start it later.",
      "Install it first with npm install -g exploroo, then run exploroo setup.",
    );
  }
  const launch: Launch = { node: lastingNode(process.execPath), relay, home: where.env.EXPLOROO_HOME };
  const plan = planSetup({ where, paths, launch, profile });
  if (plan.browsers.length === 0) {
    throw new Refusal(
      "No browser was found that Exploroo works with. Nothing was written.",
      "Install Chrome, Edge or Chromium, open it once, then run exploroo setup again.",
    );
  }
  show(plan, around);
  if (!yes && !(await terminal.agrees("Write them?"))) {
    terminal.say("Nothing was written.");
    if (!terminal.isInteractive) terminal.say("Add --yes to write them without being asked.");
    return 1;
  }
  await write(plan, around);
  terminal.say(`Written. Set up for ${inOneLine(plan.browsers.map(({ name }) => name))}.\n`);
  await chooseAi(around);
  await offerVoice(around);
  terminal.say("\nNext: open the page you want to test and press the Exploroo icon in your browser.");
  terminal.say("exploroo doctor checks that everything works. exploroo setup --remove takes this back.");
  return 0;
}
