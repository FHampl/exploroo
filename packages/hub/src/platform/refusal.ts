/** The error whose message is written for the person: what happened and what to do next. */
export class Refusal extends Error {
  readonly fix: string | undefined;

  constructor(message: string, fix?: string) {
    super(message);
    this.name = "Refusal";
    this.fix = fix;
  }
}

const KNOWN: Record<string, string> = {
  ENOSPC: "The disk is full.",
  EDQUOT: "Your disk quota is used up.",
  EACCES: "This file or folder may not be opened or changed.",
  EPERM: "This file or folder may not be opened or changed.",
  EROFS: "This disk is read-only.",
  ENOENT: "The file or folder does not exist.",
  ENOTDIR: "Part of the path is a file, not a folder.",
  EISDIR: "The path is a folder, not a file.",
};

/** The machine-readable code of an error, looked for in its causes too. Never its message. */
export function codeOf(error: unknown): string | undefined {
  for (
    let current = error, depth = 0;
    current instanceof Error && depth < 5;
    current = current.cause, depth++
  ) {
    if ("code" in current && typeof current.code === "string") return current.code;
  }
  return undefined;
}

/** Turns any failure into a `Result` problem. Unknown errors keep only their code, so no content leaks. */
export function toProblem(error: unknown, doing: string): { ok: false; problem: string; fix?: string } {
  if (error instanceof Refusal) {
    return { ok: false, problem: error.message, ...(error.fix ? { fix: error.fix } : {}) };
  }
  const code = codeOf(error);
  return {
    ok: false,
    problem: `${doing} did not work. ${KNOWN[code ?? ""] ?? `(${code ?? "unknown error"})`}`,
  };
}
