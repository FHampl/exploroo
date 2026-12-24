/** Tells a random key from a word, a selector or a record id. */

const CANDIDATE = /[\w.+/=~-]{20,}/g;
const RECORD_ID = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{24})$/i;

function kindOf(character: string): string {
  if (/\d/.test(character)) return "digit";
  if (/[a-z]/.test(character)) return "lower";
  return /[A-Z]/.test(character) ? "upper" : "";
}

/** How often a character is of another kind than the one before. Names change rarely, keys all the time. */
function changeRate(word: string): number {
  const kinds = Array.from(word, kindOf).filter(Boolean);
  const changes = kinds.filter((kind, index) => index > 0 && kind !== kinds[index - 1]).length;
  return kinds.length > 0 ? changes / kinds.length : 0;
}

function entropy(word: string): number {
  const counts = new Map<string, number>();
  for (const character of word) counts.set(character, (counts.get(character) ?? 0) + 1);
  let sum = 0;
  for (const count of counts.values()) sum -= (count / word.length) * Math.log2(count / word.length);
  return sum;
}

function isRandom(token: string): boolean {
  if (RECORD_ID.test(token)) return false;
  if (changeRate(token) >= 0.4) return true;
  const longest = token
    .split(/[-_.~+/=]+/)
    .reduce((best, part) => (part.length > best.length ? part : best), "");
  const digits = longest.replace(/\D/g, "").length;
  // Lower case with digits changes kind less often, so there the spread of the characters decides.
  const isMixed = /[a-z]/i.test(longest) && digits / longest.length >= 0.1;
  return longest.length >= 16 && isMixed && entropy(longest) > 3;
}

export function hideRandom(text: string, hidden: string): string {
  return text.replace(CANDIDATE, (token) => {
    if (!token.includes("/")) return isRandom(token) ? hidden : token;
    const parts = token.split("/").map((part) => (part.length >= 20 && isRandom(part) ? hidden : part));
    // A key can hold slashes itself. A path is made of words.
    return changeRate(token) >= 0.4 ? hidden : parts.join("/");
  });
}
