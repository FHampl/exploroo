/** Approvals: each one for the exact text of one draft, and good for one delivery. */
import type { Draft } from "@exploroo/protocol";
import type { Clock, Result } from "../ports.js";
import { type Fingerprint, fingerprintDraft } from "./fingerprint.js";

export interface ApprovalRecord {
  id: string;
  draftId: string;
  fingerprint: string;
  destinationId: string;
  at: number;
  /** `settings` when the person switched approval off for this destination. */
  by: "person" | "settings";
  /** The logged issue that this one may change, as its destination calls it. Without it, it is for a new issue. */
  changes?: string;
  /** The logged issue that gets a picture. Such a record is for one step of the upload and nothing else. */
  pictures?: string;
}

export class Approvals {
  readonly #granted = new Map<string, string>();
  readonly #fingerprint: Fingerprint;
  readonly #clock: Clock;

  constructor(options: { fingerprint: Fingerprint; clock: Clock }) {
    this.#fingerprint = options.fingerprint;
    this.#clock = options.clock;
  }

  /** Call only for the person's own click or key press. A second grant replaces the first. */
  grant(draftId: string, fingerprint: string): void {
    this.#granted.set(draftId, fingerprint);
  }

  /** Uses the approval up, also when it is refused. `attempts` is how often the draft has left already. */
  take(draft: Draft, attempts = 0): Result<ApprovalRecord> {
    const granted = this.#granted.get(draft.id);
    this.#granted.delete(draft.id);
    if (granted === undefined) {
      return {
        ok: false,
        problem: "This draft is not approved. Nothing was sent.",
        fix: "Approve it first.",
      };
    }
    if (granted !== fingerprintDraft(draft, this.#fingerprint, attempts)) {
      const problem = "The draft changed after you approved it. Nothing was sent.";
      return { ok: false, problem, fix: "Look at it again and approve it as it is now." };
    }
    return { ok: true, value: this.#record(draft, "person", attempts) };
  }

  /** For a destination whose approval the person switched off. The gate checks that again. */
  standing(draft: Draft, attempts = 0): ApprovalRecord {
    return this.#record(draft, "settings", attempts);
  }

  /** Call only for the person's own press on this change. Switching approval off never covers one. */
  change(draft: Draft, preview: string, issue: string): ApprovalRecord {
    return { ...this.#record(draft, "person", 0), fingerprint: this.#fingerprint(preview), changes: issue };
  }

  /** For one step of an upload. `by` says who let the issue itself go, or `person` for their press on Upload. */
  picture(draft: Draft, issue: string, by: ApprovalRecord["by"]): ApprovalRecord {
    return { ...this.#record(draft, by, 0), pictures: issue };
  }

  #record(draft: Draft, by: ApprovalRecord["by"], attempts: number): ApprovalRecord {
    return {
      id: this.#clock.id("approval"),
      draftId: draft.id,
      fingerprint: fingerprintDraft(draft, this.#fingerprint, attempts),
      destinationId: draft.destination.id,
      at: this.#clock.now(),
      by,
    };
  }
}
