/** Runs the session for as long as someone needs it, and closes everything in order. */
import { createEngine, type Engine } from "@exploroo/core";
import {
  createKeychain,
  createLog,
  type LocalSocket,
  makePrivateFolder,
  type Paths,
  stopAllProcesses,
} from "../platform/index.js";
import { createPluginRunner, createPluginStore } from "../plugins/index.js";
import type { Claim } from "./claim.js";
import { systemClock } from "./clock.js";
import { enginePorts } from "./engine-ports.js";
import { type Grace, Lifetime } from "./lifetime.js";
import { openPending } from "./pending.js";
import type { Porter } from "./porter.js";
import { settingsInForce } from "./settings-in-force.js";
import { Surfaces } from "./surfaces.js";

export interface Serving {
  paths: Paths;
  socket: LocalSocket;
  porter: Porter;
  claim: Claim;
  grace?: Partial<Grace>;
}

const CLOSE_WITHIN_MS = 5000;
const DAMAGED =
  "Some remarks of an earlier session could not be read from disk. A copy of the file is kept in the data folder, and everything else is here.";

const within = (ms: number, work: Promise<unknown>) =>
  Promise.race([work, new Promise((resolve) => setTimeout(resolve, ms).unref())]);

/** Tells each problem once. The engine repeats what was said to a surface that connects again. */
function tellOnce(problems: () => string[], tell: (problem: string) => void): () => void {
  let told: string[] = [];
  return () => {
    const now = problems();
    for (const problem of now.filter((one) => !told.includes(one))) tell(problem);
    told = now;
  };
}

/** Resolves when the hub has nothing left to do and everything is closed. */
export async function serve({ paths, socket, porter, claim, grace = {} }: Serving): Promise<void> {
  await makePrivateFolder(paths.data);
  const log = createLog(paths.logs);
  const [settings, pending] = await Promise.all([
    settingsInForce(paths, systemClock, { keepsLastGood: true }),
    openPending(paths.journal),
  ]);
  const tellProblems = tellOnce(
    () => [...settings.problems(), ...(pending.damaged > 0 ? [DAMAGED] : [])],
    (problem) => engine.tell(problem),
  );
  const surfaces: Surfaces = new Surfaces({
    listener: { receive: (message) => engine.receive(message) },
    onCount: (open) => lifetime.connections(open),
    onHello: tellProblems,
    onMakeRoom: () => lifetime.leave(),
  });
  const store = createPluginStore(paths.plugins);
  const runner = createPluginRunner({
    store,
    settings: () => settings.book.current,
    isSessionOn: () => engine.isOn,
  });
  const engine: Engine = createEngine(
    enginePorts({
      paths,
      socket,
      settings,
      pending,
      log,
      keychain: createKeychain(),
      plugins: { store, runner },
      send(message) {
        surfaces.send(message);
        // A session that ended and settings that changed both show in the state.
        if (message.type === "state") runner.tidy();
      },
      openHook: (call) => engine.openHook(call),
    }),
  );
  let finish = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const lifetime = new Lifetime({
    isSessionOn: () => engine.isOn,
    isDelivering: () => pending.isDelivering() || engine.isSending,
    end: finish,
    grace,
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, finish);
  const unwatch = await settings.watch(() => {
    engine.settingsChanged();
    tellProblems();
  });
  porter.onLine((line) => surfaces.add(line));
  log.note("hub.started", { pid: process.pid });

  await finished;
  lifetime.stop();
  unwatch();
  await porter.close();
  await within(CLOSE_WITHIN_MS, engine.close());
  surfaces.closeAll();
  await within(CLOSE_WITHIN_MS, socket.close());
  stopAllProcesses();
  log.note("hub.ended");
  await within(CLOSE_WITHIN_MS, log.settled());
  await claim.release();
}
