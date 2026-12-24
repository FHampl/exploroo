/** `exploroo connect <name>`: puts a key into the system keychain, or signs in through the browser. Never shows either. */
import type { AiSettings, ConnectorSettings } from "@exploroo/protocol";
import { signIn, tokenAccount } from "../destinations/index.js";
import { Refusal } from "../platform/index.js";
import { checkAi, checkDestination } from "./checks.js";
import { inWords } from "./setup-extras.js";
import type { Around } from "./surroundings.js";

type Model = Extract<AiSettings, { via: "api" }>;

async function keepKey({ terminal, keychain }: Around, account: string, label: string): Promise<void> {
  const key = await terminal.secret(
    `Paste the key for ${label}. It is not shown, and goes into your keychain:`,
  );
  if (key === "") throw new Refusal("No key was given. Nothing was changed.");
  await keychain.set(account, key);
  terminal.say("The key is in your keychain.");
}

/** Checks the way it will be used, whatever is chosen in the settings now. */
async function tell(around: Around, use: "ai" | "destination", id: string): Promise<number> {
  const { settings, terminal } = around;
  const current = { ...settings.book.current, [use]: id };
  const asIf = { ...around, settings: { ...settings, book: { current } as typeof settings.book } };
  const health = await (use === "ai" ? checkAi(asIf) : checkDestination(asIf));
  terminal.say(inWords(health));
  if (health.ready && settings.book.current[use] !== id) {
    terminal.say(`Choose it in the panel to use it. ${settings.book.current[use]} is in use now.`);
  }
  return health.ready ? 0 : 1;
}

async function connectModel(around: Around, id: string, model: Model): Promise<number> {
  await keepKey(around, model.provider, model.label);
  return tell(around, "ai", id);
}

async function connectServer(around: Around, id: string, connector: ConnectorSettings): Promise<number> {
  const { label, heldBy, server } = connector;
  const { terminal, keychain } = around;
  if (heldBy === "agent") {
    throw new Refusal(`Your agent holds ${label}, with its own sign-in.`, "Sign in to it in your agent.");
  }
  if (!server || !("url" in server) || server.signIn === "none") {
    terminal.say(`${label} needs no key.`);
    return tell(around, "destination", id);
  }
  if (server.signIn === "token") {
    await keepKey(around, tokenAccount(id), label);
    return tell(around, "destination", id);
  }
  const allowHost = (host: string) => terminal.agrees(`The sign-in goes through ${host}. Allow that?`);
  terminal.say("Your browser opens for the sign-in.");
  const signedIn = await signIn({ id, url: server.url, keychain, allowHost });
  if (!signedIn.ok) throw new Refusal(signedIn.problem, signedIn.fix);
  return tell(around, "destination", id);
}

export async function connect(around: Around, id: string): Promise<number> {
  const { ais, destinations } = around.settings.book.current;
  const destination = Object.hasOwn(destinations, id) ? destinations[id] : undefined;
  const ai = Object.hasOwn(ais, id) ? ais[id] : undefined;
  if (destination?.kind === "connector") return connectServer(around, id, destination);
  if (destination?.kind === "plugin")
    throw new Refusal(`${destination.label} is a plug-in and needs no sign-in.`);
  if (destination) throw new Refusal(`${destination.label} is on your disk and needs no sign-in.`);
  if (ai?.via === "api") return connectModel(around, id, ai);
  if (ai) throw new Refusal(`${ai.label} has its own sign-in.`, "exploroo doctor says if it is missing.");
  const names = [
    ...Object.entries(destinations).filter(
      ([, one]) => one.kind === "connector" && one.heldBy === "exploroo",
    ),
    ...Object.entries(ais).filter(([, one]) => one.via === "api"),
  ].map(([name]) => name);
  throw new Refusal(`Your settings have nothing called ${id}.`, `You can connect: ${names.join(", ")}.`);
}
