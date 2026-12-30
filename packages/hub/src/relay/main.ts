/** The program the browser starts. It passes messages between the browser and the hub, and decides nothing. */
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { ReplyMessage } from "@exploroo/protocol";
import type { LocalLine } from "../platform/local-socket.js";
import { explorooPaths } from "../platform/paths.js";
import { launch } from "../platform/processes.js";
import { Refusal } from "../platform/refusal.js";
import { homeArguments, takeHome } from "./arguments.js";
import { BUILT_AT } from "./built.js";
import { framed, frameReader } from "./framing.js";
import { joinHub } from "./join-hub.js";

const FLUSH_WITHIN_MS = 1000;
/** The browser may have sent something before it can know that the hub is gone. */
const LAST_WORDS_MS = 50;
const TOO_LARGE_IN = "This was too large for Exploroo, so it was not taken. Try it with a smaller picture.";
const NOT_TAKEN =
  "Exploroo had to start again just then, so your last click was not taken. Your drafts are safe. Look at them and click again.";
const TOO_LARGE_OUT =
  "One answer was too large for the browser, so it is not shown here. Nothing was sent anywhere, and your drafts are safe.";

/**
 * Node flags for the hub. `--disable-sigusr1` keeps a plug-in, which has the person's rights but runs behind Node's
 * permission lock, from signalling the hub to open its debugger and running code there (needs Node 22.14+, so a Node
 * that does not know the flag starts the hub without it).
 */
function hubNodeFlags(): string[] {
  return process.allowedNodeEnvironmentFlags.has("--disable-sigusr1") ? ["--disable-sigusr1"] : [];
}

let told = 0;

/** The panel shows a refusal like any other answer of Exploroo. */
function tell(text: string): void {
  const id = `relay-${process.pid}-${++told}`;
  const reply: ReplyMessage = {
    type: "reply",
    from: "exploroo",
    id,
    text,
    final: true,
    aloud: false,
    problem: true,
  };
  const frame = framed(reply);
  if (frame) process.stdout.write(frame);
}

function toBrowser(message: unknown): void {
  const frame = framed(message);
  if (frame) process.stdout.write(frame);
  else tell(TOO_LARGE_OUT);
}

/** The extension looks after a remark and after these clicks itself, and tells the person what became of them. */
const LOOKED_AFTER = ["approve", "dismiss", "edit", "merge", "answer"];

/** A click that is lost with the hub, so the person has to know. */
const isLostClick = (message: unknown) => {
  const { type, action } = (message ?? {}) as { type?: unknown; action?: unknown };
  return type === "decision" && !LOOKED_AFTER.includes(String(action));
};

/** A message that is too large leaves the line open. The end of a line shows a moment after a write on it failed. */
const isGone = (line: LocalLine) =>
  Promise.race([line.closed.then(() => true), pause(LAST_WORDS_MS / 2).then(() => false)]);

async function fromBrowser(line: LocalLine): Promise<void> {
  const read = frameReader();
  for await (const part of process.stdin) {
    for (const body of read(part as Buffer)) {
      const message: unknown = JSON.parse(body.toString("utf8"));
      await line.send(message).catch(async () => {
        if (!(await isGone(line))) tell(TOO_LARGE_IN);
        else if (isLostClick(message)) tell(NOT_TAKEN);
      });
    }
  }
}

/** Ends when what was written has left. */
function end(code: number): void {
  setTimeout(() => process.exit(code), FLUSH_WITHIN_MS).unref();
  process.stdout.end(() => process.exit(code));
}

async function main(args: string[]): Promise<void> {
  takeHome(args);
  process.stdout.on("error", () => process.exit(0));
  const hub = fileURLToPath(new URL("./hub.js", import.meta.url));
  const line = await joinHub({
    folder: explorooPaths().run,
    start: () => launch(process.execPath, [...hubNodeFlags(), hub, ...homeArguments()]),
    builtAt: BUILT_AT,
  });
  if (args.includes("--check")) {
    line.close();
    process.stdout.write("ready\n");
    return end(0);
  }
  line.onMessage(toBrowser);
  void line.closed.then(() => setTimeout(() => end(0), LAST_WORDS_MS));
  try {
    await fromBrowser(line);
  } finally {
    line.close();
    setTimeout(() => end(0), FLUSH_WITHIN_MS).unref();
  }
}

main(process.argv.slice(2)).catch((error) => {
  if (process.argv.includes("--check")) process.stdout.write("not ready\n");
  else if (error instanceof Refusal) tell([error.message, error.fix].filter(Boolean).join(" "));
  end(1);
});
