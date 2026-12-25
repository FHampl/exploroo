/** The hub process. It starts beside the relay, serves one data folder, and ends by itself. */
import { createLog, explorooPaths, openLocalSocket } from "../platform/index.js";
import { takeHome } from "../relay/arguments.js";
import { BUILT_AT } from "../relay/built.js";
import { claimFolder } from "./claim.js";
import { Porter } from "./porter.js";

async function main(): Promise<void> {
  takeHome(process.argv.slice(2));
  const paths = explorooPaths();
  const log = createLog(paths.logs);
  process.on("unhandledRejection", (error) => log.problem("hub.unhandled", error));
  process.on("uncaughtException", (error) => {
    log.problem("hub.crashed", error);
    void log.settled().then(() => process.exit(1));
  });
  const socket = await openLocalSocket(paths.run);
  const porter = new Porter(socket);
  const claim = await claimFolder(paths.run, { ...porter.door, builtAt: BUILT_AT });
  if (!claim) return socket.close();
  porter.keep(claim);
  // Loaded only now, so a hub that is not needed is gone at once.
  const { serve } = await import("./serve.js");
  await serve({ paths, socket, porter, claim });
}

await main();
process.exit(0);
