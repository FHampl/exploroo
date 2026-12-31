/** Turns data from outside into something safe to show: addresses, code and values. */

export interface SafeLink {
  href: string;
  /** What to show next to the link, so nobody opens an address unseen. */
  where: string;
}

const OPENABLE = new Set(["http:", "https:", "file:"]);

/** A link only for web and file addresses. Anything else is shown as plain text by the caller. */
export function safeLink(address: string): SafeLink | undefined {
  const url = URL.parse(address);
  if (!url || !OPENABLE.has(url.protocol)) return undefined;
  if (url.protocol === "file:") return { href: url.href, where: decodePath(url.pathname) };
  return { href: url.href, where: url.host };
}

function decodePath(path: string): string {
  try {
    return visible(decodeURIComponent(path));
  } catch {
    return path;
  }
}

/** One emoji as keyboards make it. Inside it, and nowhere else, joiners and variation marks are ordinary. */
const FLAG =
  "\\u{1F3F4}\\u{E0067}\\u{E0062}(?:\\u{E0065}\\u{E006E}\\u{E0067}|\\u{E0073}\\u{E0063}\\u{E0074}|\\u{E0077}\\u{E006C}\\u{E0073})\\u{E007F}";
const FACE = "(?!\\p{Cn})\\p{Extended_Pictographic}(?:[\\uFE0E\\uFE0F]|\\p{Emoji_Modifier})?";
const EMOJI = `${FLAG}|${FACE}(?:\\u200D${FACE})*|[0-9#*]\\uFE0F\\u20E3`;

/**
 * Characters that draw nothing, turn the reading direction or have no agreed look. The last row is what a scan of every
 * character in Chromium on a Mac found blank besides those, with the unusual spaces.
 */
const HIDDEN =
  "(?![\\n\\r\\t])[\\p{C}\\p{Default_Ignorable_Code_Point}\\u2028\\u2029" +
  "\\u2000-\\u2008\\u200A\\u205F\\u2800\\uFFFC\\u1878\\u18AA\\uA4A2\\uA4A3\\uA4B4\\uA4C1\\uA4C5\\uFA2E\\uFA2F]";
const EMOJI_OR_HIDDEN = new RegExp(`${EMOJI}|(${HIDDEN})`, "gu");

const replaceHidden = (text: string, by: (code: number) => string) =>
  text.replace(EMOJI_OR_HIDDEN, (found: string, hidden: string | undefined) =>
    hidden === undefined ? found : by(hidden.codePointAt(0) ?? 0),
  );

/** Shows each hidden character as its number, as code would write it. */
export function visible(text: string): string {
  return replaceHidden(text, (code) => {
    const digits = code.toString(16);
    return code > 0xffff ? `\\u{${digits}}` : `\\u${digits.padStart(4, "0")}`;
  });
}

/** For a text that is about to be edited: what cannot be seen cannot be corrected either. */
export const withoutHidden = (text: string) => replaceHidden(text, () => "");

interface ValueWords {
  nothing: string;
  on: string;
  off: string;
}

/** Quoted when it holds a line break, so it cannot pass for the next line, or blanks at its ends, so they show. */
const plainText = (text: string) => visible(/[\n\r]|^\s|\s$/.test(text) ? JSON.stringify(text) : text);

function linesOf(value: object, words: ValueWords): string[] {
  return Object.entries(value).flatMap(([name, inner]) => {
    const hasParts = typeof inner === "object" && inner !== null && Object.keys(inner).length > 0;
    if (!hasParts) return [`${plainText(name)}: ${describeValue(inner, words)}`];
    return linesOf(inner, words).map((line) => `${plainText(name)}.${line}`);
  });
}

/** A settings value as a person reads it. Something with parts becomes one line for each part. */
export function describeValue(value: unknown, words: ValueWords): string {
  if (value === undefined || value === null || value === "") return words.nothing;
  if (typeof value === "boolean") return value ? words.on : words.off;
  if (typeof value !== "object") return plainText(String(value));
  if (Object.keys(value).length === 0) return words.nothing;
  const isPlainList = Array.isArray(value) && value.every((one) => typeof one !== "object");
  return isPlainList
    ? value.map((one) => plainText(String(one))).join(", ")
    : linesOf(value, words).join("\n");
}

/** Bytes as the disk line shows them. Something above zero never reads as zero. */
export function megabytes(bytes: number): string {
  const amount = bytes / 1_000_000;
  if (amount === 0) return "0";
  if (amount < 0.1) return "0.1";
  return amount >= 100 ? String(Math.round(amount)) : amount.toFixed(1).replace(/\.0$/, "");
}

const LOCAL = /^(\/|[A-Za-z]:\\)/;
/** A path on this computer, as the hub gives it for a file or a report. */
export const isLocal = (link: string) => !safeLink(link) && LOCAL.test(link);
