/** The program the browser starts. It passes messages between the browser and the hub, and decides nothing. */
import { fileURLToPath } from "node:url";
import type { ReplyMessage } from "@exploroo/protocol";
import type { LocalLine } from "../platform/local-socket.js";
import { explorooPaths } from "../platform/paths.js";
import { launch } from "../platform/processes.js";
import { Refusal } from "../platform/refusal.js";
import { homeArguments, takeHome } from "./arguments.js";
import { framed, frameReader } from "./framing.js";
import { joinHub } from "./join-hub.js";

const FLUSH_WITHIN_MS = 1000;
const TOO_LARGE_IN = "This was too large for Exploroo, so it was not taken. Try it with a smaller picture.";
const TOO_LARGE_OUT =
  "One answer was too large for the browser, so it is not shown here. Nothing was sent anywhere, and your drafts are safe.";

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

async function fromBrowser(line: LocalLine): Promise<void> {
  const read = frameReader();
  for await (const part of process.stdin) {
    for (const body of read(part as Buffer)) {
      const message: unknown = JSON.parse(body.toString("utf8"));
      await line.send(message).catch(() => tell(TOO_LARGE_IN));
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
    start: () => launch(process.execPath, [hub, ...homeArguments()]),
  });
  if (args.includes("--check")) {
    line.close();
    process.stdout.write("ready\n");
    return end(0);
  }
  line.onMessage(toBrowser);
  void line.closed.then(() => end(0));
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
