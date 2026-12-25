/** Tells when a file may have changed, also when it is a link, and goes on after the system stopped telling. */
import { type FSWatcher, watch } from "node:fs";
import { realpath } from "node:fs/promises";
import { basename, dirname } from "node:path";

/** Editors write a file in several steps. */
const QUIET_MS = 80;
const AGAIN_MS = 2000;
/** On macOS, starting a second watch can lose a change made at that moment, so the file is looked at once more. */
const SETTLED_MS = 1000;

class FileWatch {
  readonly #path: string;
  readonly #onChange: () => void;
  /** By the path that is watched: the file itself, and where it leads when it is a link. */
  readonly #watchers = new Map<string, FSWatcher>();
  #waiting: NodeJS.Timeout | undefined;
  #retry: NodeJS.Timeout | undefined;
  #settled: NodeJS.Timeout | undefined;
  #isStopped = false;

  constructor(path: string, onChange: () => void) {
    this.#path = path;
    this.#onChange = onChange;
  }

  async arm(): Promise<void> {
    const real = await realpath(this.#path).catch(() => this.#path);
    if (this.#isStopped) return;
    const wanted = new Set([this.#path, real]);
    for (const [path, watcher] of this.#watchers) {
      if (wanted.has(path)) continue;
      watcher.close();
      this.#watchers.delete(path);
    }
    for (const path of wanted) if (!this.#watchers.has(path)) this.#watch(path);
  }

  stop(): void {
    this.#isStopped = true;
    clearTimeout(this.#waiting);
    clearTimeout(this.#retry);
    clearTimeout(this.#settled);
    for (const watcher of this.#watchers.values()) watcher.close();
    this.#watchers.clear();
  }

  /** Watches the folder, because editors replace files. */
  #watch(path: string): void {
    try {
      const watcher = watch(dirname(path), { persistent: false }, (_event, name) => {
        if (name === null || name === basename(path)) this.#changed();
      });
      watcher.on("error", () => this.#lost(path));
      this.#watchers.set(path, watcher);
      clearTimeout(this.#settled);
      this.#settled = setTimeout(() => this.#changed(), SETTLED_MS).unref();
    } catch {
      this.#lost(path);
    }
  }

  #changed(): void {
    clearTimeout(this.#waiting);
    this.#waiting = setTimeout(() => {
      // A link may lead elsewhere now.
      void this.arm().then(() => {
        if (!this.#isStopped) this.#onChange();
      });
    }, QUIET_MS);
  }

  /** What changed until it works again is found by looking once more. */
  #lost(path: string): void {
    this.#watchers.get(path)?.close();
    this.#watchers.delete(path);
    clearTimeout(this.#retry);
    this.#retry = setTimeout(() => this.#changed(), AGAIN_MS).unref();
  }
}

/** Returns a stop. */
export async function watchFile(path: string, onChange: () => void): Promise<() => void> {
  const file = new FileWatch(path, onChange);
  await file.arm();
  return () => file.stop();
}
