#!/usr/bin/env node
/** The `exploroo` command. */
import { parseArgs } from "node:util";
import { Refusal, toProblem } from "../platform/index.js";
import { connect } from "./connect.js";
import { doctor } from "./doctor.js";
import { showSettings } from "./settings.js";
import { setup } from "./setup.js";
import { lookAround } from "./surroundings.js";
import { systemTerminal } from "./terminal.js";
import { removeSetup } from "./unsetup.js";
import { VERSION } from "./version.js";
import { voice } from "./voice.js";

const HELP = `exploroo <command>

  setup            Lets your browser start Exploroo. Shows what it writes and asks first.
    --yes            Writes without asking
    --remove         Takes everything back that setup wrote
    --profile <dir>  Only for a browser started with this profile folder
  doctor           Checks everything Exploroo needs, and says how to fix what is not right
  connect <name>   Stores the key or the sign-in of a destination or a model
  voice install    Downloads the voice pack for this device
  voice remove     Deletes it
  settings         Shows where your settings are, and any mistake in them
  version          Shows the version`;

const OPTIONS = {
  yes: { type: "boolean", short: "y", default: false },
  remove: { type: "boolean", default: false },
  profile: { type: "string" },
  help: { type: "boolean", short: "h", default: false },
  version: { type: "boolean", default: false },
} as const;

function readArguments() {
  try {
    return parseArgs({ options: OPTIONS, allowPositionals: true });
  } catch (error) {
    const [reason = ""] = error instanceof Error ? error.message.split(/\. |\n/) : [];
    throw new Refusal(`${reason}.`, "exploroo --help lists what there is.");
  }
}

async function run(): Promise<number> {
  const terminal = systemTerminal();
  const { values, positionals } = readArguments();
  const [command, name] = positionals;
  if (values.version || command === "version") {
    terminal.say(VERSION);
    return 0;
  }
  if (values.help || command === undefined || command === "help") {
    terminal.say(HELP);
    return 0;
  }
  const around = await lookAround(terminal);
  switch (command) {
    case "setup":
      return values.remove ? removeSetup(around, values) : setup(around, values);
    case "doctor":
      return doctor(around, values.profile);
    case "connect":
      if (name) return connect(around, name);
      throw new Refusal("Say what to connect.", "For example exploroo connect claude.");
    case "voice":
      return voice(around, name ?? "");
    case "settings":
      return showSettings(around);
    default:
      throw new Refusal(`There is no command called ${command}.`, "exploroo --help lists what there is.");
  }
}

run()
  .catch((error) => {
    const { problem, fix } = toProblem(error, "This");
    process.stderr.write(`${problem}\n${fix ? `${fix}\n` : ""}`);
    return 1;
  })
  .then((code) => process.exit(code));
