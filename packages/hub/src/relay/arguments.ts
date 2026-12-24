/** What the launcher and the relay hand on when they start the next program. */

/**
 * `--home` moves settings and data to another folder. A browser and a detached hub do not pass the variable on, so it
 * travels as an argument.
 */
export function takeHome(args: readonly string[]): void {
  const at = args.indexOf("--home");
  const home = at < 0 ? undefined : args[at + 1];
  if (home) process.env.EXPLOROO_HOME = home;
}

export function homeArguments(): string[] {
  const home = process.env.EXPLOROO_HOME;
  return home ? ["--home", home] : [];
}
