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

/** Characters that draw nothing or turn the reading direction, which can make code look like other code. */
const HIDDEN = /(?![\n\r\t])[\p{Cc}\p{Cf}\u2028\u2029]/gu;

export function visible(text: string): string {
  return text.replace(HIDDEN, (hidden) => `\\u${(hidden.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`);
}

interface ValueWords {
  nothing: string;
  on: string;
  off: string;
}

/** Quoted when it holds a line break, so a value can never pass for the next line of the list. */
const plainText = (text: string) => visible(/[\n\r]/.test(text) ? JSON.stringify(text) : text);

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
