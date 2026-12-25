/** What goes wrong in the app, as `errors-main.ts` reports it. A content script cannot hear any of it itself. */
import type { Trouble } from "@exploroo/protocol";
import { bareAddress, safeText } from "../redact/scrub.js";
import { CHANNEL, READY, STOP } from "./channel.js";

type NewTrouble = Omit<Trouble, "at">;

const LONGEST = 2000;
/** More text than this is not looked at, because hiding secrets in it would cost the app time. */
const LONGEST_RAW = 6000;

function troubleFrom(raw: unknown): NewTrouble | undefined {
  if (typeof raw !== "object" || raw === null || !("kind" in raw) || !("message" in raw)) return undefined;
  const { kind, message } = raw;
  if ((kind !== "console" && kind !== "uncaught") || typeof message !== "string") return undefined;
  const address = "address" in raw && typeof raw.address === "string" ? bareAddress(raw.address) : "";
  const said = safeText(message.slice(0, LONGEST_RAW), LONGEST);
  return address ? { kind, message: said, address } : { kind, message: said };
}

/** Gives the page its own console back, also when no session ever got to listen to it. */
export function restoreConsole(): void {
  document.dispatchEvent(new CustomEvent(STOP));
}

export class TroubleEar {
  readonly #report: (trouble: NewTrouble) => void;

  constructor(report: (trouble: NewTrouble) => void) {
    this.#report = report;
  }

  start(): void {
    document.addEventListener(CHANNEL, this.#hear);
    document.dispatchEvent(new CustomEvent(READY));
  }

  stop(): void {
    document.removeEventListener(CHANNEL, this.#hear);
    restoreConsole();
  }

  /** The page can forge every bit of this. It is data about the app and nothing more. */
  readonly #hear = (event: Event): void => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (typeof detail !== "string" || detail.length > LONGEST_RAW * 2) return;
    if (detail === "") {
      document.dispatchEvent(new CustomEvent(READY));
      return;
    }
    try {
      const trouble = troubleFrom(JSON.parse(detail));
      if (trouble) this.#report(trouble);
    } catch {
      // Not our script's words, so there is nothing to report.
    }
  };
}
