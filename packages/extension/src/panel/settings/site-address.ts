/** Turns what a person types or pastes into the address of a site. */

/** What runs on this computer has no certificate as a rule. */
const ON_THIS_COMPUTER = /^(localhost|[^/:]+\.localhost|127(\.\d{1,3}){3}|\[::1\])(?=[:/?#]|$)/i;

/** `undefined` for what is no address, and for `*`, which would let in more than one site. */
export function siteTyped(text: string): string | undefined {
  const typed = text.trim();
  if (typed === "" || /[\s*\\@]/.test(typed)) return undefined;
  const isWhole = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed);
  const url = URL.parse(isWhole ? typed : `${ON_THIS_COMPUTER.test(typed) ? "http" : "https"}://${typed}`);
  return url && /^https?:$/.test(url.protocol) ? url.origin : undefined;
}
