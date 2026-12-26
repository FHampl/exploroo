/** What the delivery desk needs from the hub: a journal on disk, and a courier that makes the call. */
import type { Draft } from "@exploroo/protocol";
import type { CallOutcome, Result } from "../ports.js";
import type { ApprovalRecord, Approvals } from "./approvals.js";
import type { Fingerprint } from "./fingerprint.js";
import type { Prepared } from "./prepare.js";

export interface JournalEntry {
  draft: Draft;
  /** How often this draft has left. */
  attempts: number;
}

/** Undelivered drafts on disk. `put` resolves only when the entry would survive a crash. */
export interface Journal {
  put(entry: JournalEntry): Promise<void>;
  all(): Promise<JournalEntry[]>;
  remove(draftId: string): Promise<void>;
}

/**
 * Takes one approved draft to its destination, through the policy gate. Has its own timeout.
 * Answers `refused` only when it is certain that no issue was made. A rejected promise counts as `unknown`.
 */
export interface Courier {
  send(
    draft: Draft,
    fields: Record<string, unknown> | undefined,
    approval: ApprovalRecord,
  ): Promise<CallOutcome>;
}

export interface DeskOptions {
  journal: Journal;
  courier: Courier;
  approvals: Approvals;
  fingerprint: Fingerprint;
  /** Usually `prepareDelivery` with the settings in force and the tool's schema. */
  prepare(draft: Draft): Result<Prepared> | Promise<Result<Prepared>>;
  /** What a refusal means, in words for the person. Must not throw. */
  explain?(draft: Draft, refused: Extract<CallOutcome, { status: "refused" }>): Partial<Draft>;
  /** Before the call leaves: what the draft holds now and is written elsewhere too, such as its remarks, goes from there. */
  beforeCall?(draft: Draft): Promise<void>;
  /**
   * Before "logged" is said: what else the issue left on disk goes, such as its pictures. Gives the folder of those that
   * the destination does not take, and if the issue can be changed from here.
   */
  beforeLogged?(draft: Draft): Promise<Pick<Draft, "picturesIn" | "changing"> | undefined>;
  /** The approval switch of a destination. */
  needsApproval(destinationId: string): boolean;
  /** Called after every change of a draft, for the panel. Must not throw. */
  changed?(draft: Draft): void;
  /** Called when something about a logged issue is new. Must not throw. */
  amended?(draft: Draft): void;
}
