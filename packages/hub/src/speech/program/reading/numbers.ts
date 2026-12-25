/** Numbers as a person says them: amounts, times, decimals and long ids. */

const ONES =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const SCALES: [size: number, name: string][] = [
  [1e9, "billion"],
  [1e6, "million"],
  [1e3, "thousand"],
  [100, "hundred"],
];
/** Longer ones are ids, and are read digit by digit. */
const LONGEST_NUMBER = 12;

const MONEY: Record<string, [one: string, many: string, part: string]> = {
  $: ["dollar", "dollars", "cents"],
  "€": ["euro", "euros", "cents"],
  "£": ["pound", "pounds", "pence"],
};

export function digits(text: string): string {
  return [...text].map((digit) => (digit === "0" ? "oh" : ONES[Number(digit)])).join(" ");
}

export function whole(value: number): string {
  if (value < 20) return ONES[value] ?? "";
  if (value < 100) {
    const rest = value % 10;
    return `${TENS[Math.floor(value / 10)]}${rest > 0 ? ` ${ONES[rest]}` : ""}`;
  }
  const [size, name] = SCALES.find(([one]) => value >= one) ?? [100, "hundred"];
  const rest = value % size;
  return `${whole(Math.floor(value / size))} ${name}${rest > 0 ? ` ${whole(rest)}` : ""}`;
}

/** "1,254", "404", "007" or "3.75". */
export function number(text: string): string {
  const [before = "", after] = text.replaceAll(",", "").split(".");
  const isId = before.length > LONGEST_NUMBER || (before.length > 1 && before.startsWith("0"));
  const head = isId ? digits(before) : whole(Number(before));
  return after === undefined ? head : `${head} point ${digits(after)}`;
}

function money(sign: string, amount: string): string {
  const [one, many, part] = MONEY[sign] ?? ["", "", ""];
  const [before = "0", after = ""] = amount.replaceAll(",", "").split(".");
  const head = `${number(before)} ${Number(before) === 1 ? one : many}`;
  const rest = Number(after.padEnd(2, "0").slice(0, 2));
  return rest > 0 ? `${head} and ${whole(rest)} ${part}` : head;
}

function time(hours: string, minutes: string): string {
  if (Number(minutes) === 0) return whole(Number(hours));
  return `${whole(Number(hours))} ${minutes.startsWith("0") ? digits(minutes) : whole(Number(minutes))}`;
}

/** A code such as 404 or 500 is said the way people say it. */
function status(code: string): string {
  return code.endsWith("00") ? number(code) : digits(code).replace(/^(\w+) (oh|\w+) (\w+)$/, "$1 $2 $3");
}

const AMOUNT = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;

/** Replaces every number in a text by words. */
export function numbersInWords(text: string): string {
  return text
    .replace(new RegExp(String.raw`([$€£])\s?(${AMOUNT})`, "g"), (_, sign, amount) => money(sign, amount))
    .replace(new RegExp(String.raw`(${AMOUNT})\s?%`, "g"), (_, amount) => `${number(amount)} percent`)
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, hours, minutes) => time(hours, minutes))
    .replace(/(?<![\d.,])[45]\d\d(?=\s+(?:error|status|response|page)\b)/gi, status)
    .replace(new RegExp(AMOUNT, "g"), (amount) => ` ${number(amount)} `);
}
