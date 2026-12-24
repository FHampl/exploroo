/** Runs in the page's own world during a session and reports console errors, uncaught errors and unhandled rejections. */
import { CHANNEL, READY, STOP } from "./path/channel.js";

const MOST_WAITING = 50;
const LONGEST = 4000;

/** Taken before the app can replace them. The app can still forge a report, so all of it is only data. */
const { stringify } = JSON;
const { apply, getOwnPropertyDescriptor, ownKeys } = Reflect;
const emit = document.dispatchEvent.bind(document);
// biome-ignore lint/suspicious/noConsole: listening to the app's console is what this file is for
const original = console.error;

const isPlain = (value: unknown) =>
  value === null || (typeof value !== "object" && typeof value !== "function");

/** A few plain fields. Reads no getter, so looking at the app's objects never runs the app's code. */
function fieldsOf(value: object): string {
  const fields: string[] = [];
  for (const key of ownKeys(value).slice(0, 8)) {
    const field = getOwnPropertyDescriptor(value, key);
    if (field && "value" in field && isPlain(field.value))
      fields.push(`${String(key)}: ${String(field.value)}`);
  }
  return `{${fields.join(", ")}}`;
}

function wordsOf(value: unknown): string {
  try {
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    return isPlain(value) ? String(value) : fieldsOf(value as object);
  } catch {
    return "(unreadable)";
  }
}

/** `%s` and its kind take the next argument, as the console does. */
function sentence(values: unknown[]): string {
  const [first, ...rest] = values;
  if (typeof first !== "string") return values.map(wordsOf).join(" ");
  const filled = first.replace(/%[sdifoOc]/g, (sign) => {
    if (rest.length === 0) return sign;
    const next = wordsOf(rest.shift());
    return sign === "%c" ? "" : next;
  });
  return [filled, ...rest.map(wordsOf)].join(" ");
}

const waiting: string[] = [];
let isHeard = false;
let isStopped = false;

function report(kind: "console" | "uncaught", message: string, address = ""): void {
  if (isStopped) return;
  const detail = stringify({ kind, message: message.slice(0, LONGEST), address: address.slice(0, LONGEST) });
  if (isHeard) emit(new CustomEvent(CHANNEL, { detail }));
  else if (waiting.length < MOST_WAITING) waiting.push(detail);
}

function watched(this: unknown, ...values: unknown[]): void {
  report("console", sentence(values));
  apply(original, this, values);
}

function onRejection({ reason }: PromiseRejectionEvent): void {
  report("uncaught", `unhandled rejection: ${wordsOf(reason)}`);
}

function onError({ message, filename, lineno }: ErrorEvent): void {
  // Without a message it is a picture or a script that did not load. The worker reports those requests.
  if (message) report("uncaught", lineno > 0 ? `${message} (line ${lineno})` : message, filename);
}

function onReady(): void {
  isHeard = true;
  for (const detail of waiting.splice(0)) emit(new CustomEvent(CHANNEL, { detail }));
}

/** An app that has wrapped the console itself keeps our function in its chain, so it must fall silent too. */
function stop(): void {
  isStopped = true;
  // biome-ignore lint/suspicious/noConsole: gives the app its own console back
  if (console.error === watched) console.error = original;
  removeEventListener("error", onError, true);
  removeEventListener("unhandledrejection", onRejection, true);
  document.removeEventListener(READY, onReady);
  document.removeEventListener(STOP, stop);
  waiting.length = 0;
}

// Injected a second time, the earlier copy steps aside first.
emit(new CustomEvent(STOP));
console.error = watched;
addEventListener("error", onError, true);
addEventListener("unhandledrejection", onRejection, true);
document.addEventListener(READY, onReady);
document.addEventListener(STOP, stop);
emit(new CustomEvent(CHANNEL, { detail: "" }));
