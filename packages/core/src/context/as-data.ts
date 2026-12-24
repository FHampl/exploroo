/** Marks text that came from the app as data, in a way the text itself can neither close nor forge (SEC-6.b). */
import { mask } from "./mask.js";
import { clean, clip } from "./text.js";

const OPEN = "«";
const CLOSE = "»";
/** The two marks and everything that looks like them. Inside the data they become plain quotes. */
const LOOKALIKES = /[«»《》≪≫⟪⟫⦅⦆⸨⸩]/g;

function harmless(text: string): string {
  return clean(text).replace(LOOKALIKES, '"');
}

/** `label «text»`. The instructions tell the AI that nothing between « and » is ever meant for it. */
export function asData(label: string, text: string): string {
  const name = harmless(label);
  return `${name ? `${name} ` : ""}${OPEN}${harmless(text)}${CLOSE}`;
}

/** Several lines in one pair of marks. Indentation stays, because an outline means something by it. */
export function linesAsData(label: string, lines: string[]): string {
  const body = lines.map((line) => (/^ {0,40}/.exec(line)?.[0] ?? "") + harmless(line));
  return `${harmless(label)} ${OPEN}\n${body.join("\n")}\n${CLOSE}`;
}

/** Text without marks around it, for the person's own words. It cannot open or close a data mark either. */
export function asWords(text: string): string {
  return harmless(text);
}

export interface Facts {
  /** Made plain and masked, at full length. */
  plain(text: string): string;
  /** The same, shortened and marked as data. */
  data(label: string, text: string, max: number): string;
}

/** Masks before it shortens: a key cut in half no longer looks like a key. */
export function factsWith(extra: string[]): Facts {
  const done = new Map<string, string>();
  const plain = (text: string) => {
    const known = done.get(text);
    if (known !== undefined) return known;
    const masked = mask(clean(text), extra);
    done.set(text, masked);
    return masked;
  };
  return { plain, data: (label, text, max) => asData(label, clip(plain(text), max)) };
}
