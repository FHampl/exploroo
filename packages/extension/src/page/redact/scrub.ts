/** Hides what looks like a secret in any text, before the text can leave the page. The hub looks a second time. */
import { hideRandom } from "./random.js";

export const HIDDEN = "[masked]";

const SECRET_WORDS =
  /pass(?:word|code|phrase)|passwd|\bpwd\b|secret|\btoken|api[\s_-]?key|access[\s_-]?key|private[\s_-]?key|card[\s_-]?(?:no|num|nr)|\bcc[\s_-]|\bcv[vc]2?\b|security[\s_-]?code|one[\s_-]?time|\botp\b|\b2fa\b|\bpin\b|\biban\b|\bssn\b|recovery[\s_-]?(?:code|phrase)|seed[\s_-]?phrase|account number/i;

const KEYS = [
  /-----BEGIN [A-Z ]{1,40}-----[\s\S]*?(?:-----END [A-Z ]{1,40}-----|$)/g,
  /\beyJ[\w-]{6,}\.[\w-]{6,}(?:\.[\w-]*)?/g,
  /\b(?:sk|pk|rk|ghp|gho|ghs|glpat|npm|xai|xox[abprs]|github_pat|whsec)[-_][\w-]{10,}/g,
  /\b(?:AKIA|ASIA|AIza)[\w-]{12,}/g,
  /\b(?:bearer|basic)\s+(?=\S*\d)[\w.+/=-]{8,}/gi,
  // A bank account number.
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g,
];

/** `API key: x` and `PIN 1234`: the name stays, what follows goes. */
const LABELLED = new RegExp(
  `((?:${SECRET_WORDS.source})(?:[^\\n:=]{0,12}[:=]\\s{0,5}|\\s{1,5}(?=\\S{0,100}\\d)))\\S{3,}`,
  "gi",
);
const QUERY_VALUE = /([?&][\w.[\]%~-]{1,100}=)[^\s&#"'<>)]+/g;
const DIGIT_RUN = /\d(?:[ -]?\d){12,18}/g;

export const saysSecret = (text: string) => SECRET_WORDS.test(text);

function isCard(run: string): boolean {
  const digits = Array.from(run.replace(/\D/g, ""), Number).reverse();
  if (digits.length < 13 || digits.length > 19) return false;
  const sum = digits.reduce((total, digit, index) => {
    const value = index % 2 === 1 ? digit * 2 : digit;
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The person's own strings from the settings, as one pattern. Shorter than two characters would hide everything. */
export function ownPattern(patterns: string[]): RegExp | undefined {
  const usable = patterns.map((one) => one.trim()).filter((one) => one.replace(/[*\s]/g, "").length >= 2);
  if (usable.length === 0) return undefined;
  let groups = 0;
  const sourceOf = (pattern: string) => {
    const [first = "", ...rest] = pattern.split(/\*+/).map(escaped);
    const others = rest.map((part) => {
      if (!part) return "\\S*";
      groups += 1;
      // The look-ahead takes the nearest match and never tries another, so no text can make this slow.
      return `(?=(\\S{0,200}?${part}))\\${groups}`;
    });
    return `${first}${others.join("")}`;
  };
  return new RegExp(usable.map(sourceOf).join("|"), "gi");
}

let own: RegExp | undefined;

/** Set once per state from the worker. Kept here so that no caller can forget it. */
export function hideAlso(patterns: string[]): void {
  own = ownPattern(patterns);
}

export function scrub(text: string): string {
  let safe = own ? text.replace(own, HIDDEN) : text;
  for (const key of KEYS) safe = safe.replace(key, HIDDEN);
  safe = safe
    .replace(DIGIT_RUN, (run) => (isCard(run) ? HIDDEN : run))
    .replace(LABELLED, `$1${HIDDEN}`)
    .replace(QUERY_VALUE, "$1…");
  return hideRandom(safe, HIDDEN);
}

export const clean = (text: string) => text.replace(/\s+/g, " ").trim();

export function cut(text: string, most: number): string {
  return text.length <= most ? text : `${text.slice(0, most - 1).trimEnd()}…`;
}

/** Any text of the page, ready to leave it. */
export const safeText = (text: string, most: number) => cut(scrub(clean(text)), most);

/** An address without query, fragment or sign-in (CTX-1.a). */
export function bareAddress(address: string): string {
  try {
    const { origin, protocol, pathname } = new URL(address, location.href);
    if (protocol === "data:" || protocol === "blob:") return protocol;
    return cut(scrub(`${origin === "null" ? protocol : origin}${pathname}`), 1000);
  } catch {
    return "";
  }
}
