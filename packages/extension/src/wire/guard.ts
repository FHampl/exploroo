/** The page side's cheap check of what the worker sends. Anything unexpected is dropped, and a broken state means off. */
import type { MarkAnswer } from "./from-page.js";
import type { PageState, ToPage } from "./to-page.js";

type Loose = { [key: string]: unknown };

const isObject = (value: unknown): value is Loose => typeof value === "object" && value !== null;
const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === "string");
const isNumber = (value: unknown): value is number => Number.isInteger(value);

const SIGNS = ["on", "listening", "thinking", "waiting"];
const KINDS = ["bug", "improvement", "question"];
const PLAIN = ["leave", "clear-marks", "flush", "measure", "outline"];

function isRunning(state: Loose): boolean {
  const { sites, readValues, mask, pointing, talking, handsFree, sign } = state;
  return (
    [sites, readValues, mask].every(isTexts) &&
    typeof pointing === "boolean" &&
    typeof talking === "boolean" &&
    typeof handsFree === "boolean" &&
    isObject(sign) &&
    SIGNS.includes(sign.state as string) &&
    isNumber(sign.waiting)
  );
}

export function readState(value: unknown): PageState {
  const isOn = isObject(value) && value.on === true && isRunning(value);
  return isOn ? (value as unknown as PageState) : { on: false };
}

export function readToPage(value: unknown): ToPage | undefined {
  if (!isObject(value)) return undefined;
  const { type, number, kind } = value;
  if (type === "state") return { type, state: readState(value.state) };
  if (type === "sign") return typeof value.shown === "boolean" ? { type, shown: value.shown } : undefined;
  const isKnown =
    PLAIN.includes(type as string) ||
    (isNumber(number) &&
      (type === "remove-mark" ||
        type === "element" ||
        (type === "mark-kind" && KINDS.includes(kind as string))));
  return isKnown ? (value as unknown as ToPage) : undefined;
}

export function readMarkAnswer(value: unknown): MarkAnswer {
  const number = isObject(value) ? value.number : null;
  return { number: isNumber(number) ? number : null };
}
