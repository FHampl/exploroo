/** Keeps keys and sign-ins in the system's own keychain. A secret never reaches a command line, an error or a log. */
import { findTool } from "./find-tool.js";
import { macKeychain } from "./keychain-mac.js";
import { windowsKeychain } from "./keychain-windows.js";
import { explorooPaths, SYSTEM } from "./paths.js";
import { runCommand } from "./processes.js";
import { Refusal } from "./refusal.js";

export interface Keychain {
  /** `undefined` when nothing is stored for the account. */
  get(account: string): Promise<string | undefined>;
  set(account: string, secret: string): Promise<void>;
  /** Fine when there was nothing. */
  delete(account: string): Promise<void>;
}

const ACCOUNT = /^[a-z0-9][a-z0-9._-]{0,80}$/;
/** Line breaks would end the command that carries the secret. No key or token needs anything else. */
const SECRET = /^[\x20-\x7e]{1,32000}$/;

function linuxKeychain(): Keychain {
  const run = async (action: string, account: string, input?: string) => {
    const command = await findTool("secret-tool");
    if (!command) {
      throw new Refusal(
        "The system keychain cannot be reached.",
        "Install secret-tool (package libsecret-tools).",
      );
    }
    const label = action === "store" ? ["--label=Exploroo"] : [];
    const args = [action, ...label, "service", "exploroo", "account", account];
    const bus = process.env.DBUS_SESSION_BUS_ADDRESS;
    const env = bus ? { DBUS_SESSION_BUS_ADDRESS: bus } : {};
    return runCommand({ command, args, env, timeoutMs: 60_000, ...(input === undefined ? {} : { input }) });
  };
  return {
    async get(account) {
      const { code, output } = await run("lookup", account);
      return code === 0 && output !== "" ? output : undefined;
    },
    async set(account, secret) {
      await run("store", account, secret);
    },
    async delete(account) {
      await run("clear", account);
    },
  };
}

function forThisSystem(): Keychain {
  if (SYSTEM === "mac") return macKeychain();
  return SYSTEM === "windows" ? windowsKeychain(explorooPaths().keys) : linuxKeychain();
}

/** Checks names and secrets, and reads back what was stored, because the system tools do not always say. */
export function createKeychain(system: Keychain = forThisSystem()): Keychain {
  const checked = (account: string) => {
    if (!ACCOUNT.test(account)) throw new Refusal("The name of the key is not valid.");
    return account;
  };
  return {
    get: async (account) => system.get(checked(account)),
    delete: async (account) => system.delete(checked(account)),
    async set(account, secret) {
      checked(account);
      if (!SECRET.test(secret)) {
        throw new Refusal("The key holds characters no key has.", "Copy it again, without line breaks.");
      }
      await system.set(account, secret);
      if ((await system.get(account)) !== secret) {
        throw new Refusal(
          "The system keychain did not store the key.",
          "Unlock your keychain and try again.",
        );
      }
    },
  };
}
