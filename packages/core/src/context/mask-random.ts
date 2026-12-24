/** Tells a random token from a word, a path, a selector or a record id by how often its characters change kind. */

const CANDIDATE = /[A-Za-z0-9+/_-]{24,}={0,2}/g;
const RECORD_IDS =
  /(?<![0-9a-z])(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24}|[0-7][0-9a-hjkmnp-tv-z]{25})(?![0-9a-z])/gi;
const LONG_HEX = /(?<![0-9a-z])(?=[0-9]*[a-f])(?=[a-f]*[0-9])[0-9a-f]{32,}(?![0-9a-z])/i;

function kindOf(character: string): string {
  if (character >= "0" && character <= "9") return "digit";
  if (character >= "a" && character <= "z") return "lower";
  return character >= "A" && character <= "Z" ? "upper" : "";
}

/** Joined names with a build suffix, such as `OrderSummary_totalRow__3xK9a`, come close to random and must stay. */
function threshold(token: string): number {
  if (!/\d/.test(token)) return 0.5;
  return /[-_]/.test(token) ? 0.45 : 0.35;
}

/** In random text about every second character differs in kind from the one before. In names, far fewer do. */
function looksRandom(token: string): boolean {
  if (LONG_HEX.test(token)) return true;
  const rest = token.replace(RECORD_IDS, "-");
  let letters = 0;
  let changes = 0;
  let before = "";
  for (const character of rest) {
    const kind = kindOf(character);
    if (kind) letters++;
    if (kind && before && kind !== before) changes++;
    before = kind;
  }
  return letters >= 24 && changes / letters >= threshold(rest);
}

export function hideRandom(text: string, hidden: string): string {
  return text.replace(CANDIDATE, (candidate) => {
    if (/[+=]/.test(candidate) && looksRandom(candidate)) return hidden;
    return candidate
      .split("/")
      .map((part) => (looksRandom(part) ? hidden : part))
      .join("/");
  });
}
