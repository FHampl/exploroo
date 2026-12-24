/** Finds payment card numbers by their grouping, first digit and check digit. */

const GAP = "[ \\u00a0.-]?";
/** Groups of four, or 4-6-5 for the two issuers that use it. The gap must be the same all the way. */
const CARD_SHAPE = new RegExp(
  `(?<!\\d)(?<!\\d\\.)(?:3\\d{3}(${GAP})\\d{6}\\1\\d{4,5}|[2-6]\\d{3}(${GAP})\\d{4}\\2\\d{4}\\2\\d{1,4}(?:\\2\\d{1,3})?)(?!\\d)`,
  "g",
);

function passesCheckDigit(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[digits.length - 1 - index]);
    const doubled = index % 2 === 1 ? digit * 2 : digit;
    sum += doubled > 9 ? doubled - 9 : doubled;
  }
  return sum % 10 === 0;
}

function isCard(digits: string): boolean {
  if (digits.length < 13 || (digits.length === 13 && !digits.startsWith("4"))) return false;
  return passesCheckDigit(digits);
}

/** How much of the match is a card. `4111 1111 1111 1111 12/26` runs on into the expiry date. */
function cardLength(match: string): number {
  if (isCard(match.replace(/\D/g, ""))) return match.length;
  const four = /^\d{4}(\D)\d{4}\1\d{4}\1\d{4}(?!\d)/.exec(match)?.[0];
  return four && isCard(four.replace(/\D/g, "")) ? four.length : 0;
}

export function hideCards(text: string, hidden: string): string {
  const shape = new RegExp(CARD_SHAPE);
  let safe = "";
  let from = 0;
  for (let found = shape.exec(text); found; found = shape.exec(text)) {
    const length = cardLength(found[0]);
    if (length > 0) {
      safe += text.slice(from, found.index) + hidden;
      from = found.index + length;
    }
    // A number in front can hide the start of a card, so a miss moves on by one character only.
    shape.lastIndex = length > 0 ? from : found.index + 1;
  }
  return safe + text.slice(from);
}
