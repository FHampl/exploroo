/** The second redaction pass: hides what looks like a secret before text reaches an AI (SEC-5.c). */
import { hideCards } from "./mask-cards.js";
import { hideOwn } from "./mask-own.js";
import { hideRandom } from "./mask-random.js";

export const HIDDEN = "[masked]";

const PRIVATE_KEY =
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----|$)/g;

const KNOWN_KEYS = [
  /\b[spr]k[-_](?=[\w-]*(?:\d|[A-Z]|[a-z]{16}))[\w-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_\w{16,}/g,
  /\bglpat-[\w-]{16,}/g,
  /\bnpm_[A-Za-z0-9]{30,}/g,
  /\bxai-[\w-]{20,}/g,
  /\bxox[abeoprs]-[\w-]{10,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{12,}/g,
  /\bAIza[\w-]{30,}/g,
  /\bya29\.[\w-]{16,}/g,
  // A JSON web token, also one that was cut off.
  /\beyJ[\w-]{8,}(?:\.[\w-]*){0,4}/g,
];

/** Words that follow "password:" in a message for people. Hiding them would hide the bug. */
const ORDINARY =
  "(?!(?:is|are|was|has|must|should|needs?|can(?:not|'t)?|not|no|too|the|a|an|your|please|enter|field|required|missing|empty|invalid|incorrect|wrong|expired|expected|null|undefined|true|false|none)(?![\\w-]))";
/** `.password:nth-child(2)` is a selector, not a password. */
const NOT_PSEUDO =
  "(?!:(?:nth-(?:last-)?(?:child|of-type)\\(|(?:first|last|only)-(?:child|of-type)|(?:not|is|has|where)\\(|(?:hover|focus|disabled|enabled|checked|invalid|required)(?![\\w-])))";
const NAMES =
  "(?:pass(?:word|wd|phrase|code)|pwd|secret|api[-_ ]?key|private[-_ ]?key|access[-_ ]?key|token|session[-_ ]?id|sessid|\\b(?:pin|otp|cvv2?|cvc2?))(?:[-_]?(?:confirm(?:ation)?|again|repeat|value|hash|key))?";
const QUOTED = "\\\\?\"[^\"\\\\]{0,2000}\\\\?\"|\\\\?'[^'\\\\]{0,2000}\\\\?'";
const PAIR = new RegExp(
  `(${NAMES}\\\\?["']?${NOT_PSEUDO}\\s{0,5}[:=]\\s{0,5})${ORDINARY}(?:\\[masked\\]|${QUOTED}|\\\\?["']?[^\\s,;&"'<>]+)`,
  "gi",
);
const AUTHORIZATION = new RegExp(
  `(authorization\\\\?["']?\\s{0,5}[:=]\\s{0,5}\\\\?["']?)${ORDINARY}(?:\\[masked\\]|(?:(?:bearer|basic|digest|token)\\s{1,5})?[^\\s"',;]+)`,
  "gi",
);
const BEARER = /\b([Bb]earer\s{1,5})(?=\S*[0-9A-Z])[\w.~+/=-]{8,}/g;
const COOKIES = /\b((?:set-)?cookie["']?\s{0,5}:\s{0,5}["']?)[^\s;=]+=[^\s;]*(?:;\s?[^\s;=]+=[^\s;]*)*/gi;
const SIGN_IN_ADDRESS = /(:\/\/)[^\s/@:]{1,200}:[^\s/@]{1,200}@/g;
const QUERY_VALUE = /([?&][\w.[\]%~-]{1,100}=|#[\w.~-]{1,100}=)[^\s&#"'<>)]+/g;

/**
 * Hides keys, sign-ins, card numbers and values in addresses. `extra` holds the person's own strings, where `*`
 * stands for a run of characters without a space.
 *
 * Kept on purpose, because a bug report is useless without them: UUIDs, ULIDs and 24-digit record ids, prices,
 * order numbers, selectors. The price: a secret in the shape of a UUID is hidden only beside a name such as
 * `token=`, and a 40-digit commit id is hidden, because an API secret looks the same.
 */
export function mask(text: string, extra: string[] = []): string {
  let safe = hideOwn(text, extra, HIDDEN).replace(PRIVATE_KEY, HIDDEN);
  for (const key of KNOWN_KEYS) safe = safe.replace(key, HIDDEN);
  safe = safe
    .replace(SIGN_IN_ADDRESS, `$1${HIDDEN}@`)
    .replace(COOKIES, `$1${HIDDEN}`)
    .replace(AUTHORIZATION, `$1${HIDDEN}`)
    .replace(BEARER, `$1${HIDDEN}`)
    .replace(QUERY_VALUE, "$1…")
    .replace(PAIR, `$1${HIDDEN}`);
  return hideCards(hideRandom(safe, HIDDEN), HIDDEN);
}
