/** Says in plain words why a model did not answer. Never quotes the provider, which may repeat a part of the key. */
import { Refusal } from "../../platform/index.js";
import type { Problem } from "../deps.js";
import type { ModelTurn } from "./talk.js";

interface Failure {
  status?: unknown;
  code?: unknown;
  type?: unknown;
  message?: unknown;
  cause?: unknown;
  error?: unknown;
  headers?: unknown;
}

const asFailure = (error: unknown): Failure => (typeof error === "object" && error !== null ? error : {});

/** The provider's own word for what went wrong, wherever its SDK puts it. */
function kindOf(error: unknown): string {
  const { code, type, error: body } = asFailure(error);
  const inner = asFailure(asFailure(body).error ?? body);
  return [code, type, inner.type, inner.code].filter((one) => typeof one === "string").join(" ");
}

function refusalIn(error: unknown): Refusal | undefined {
  for (let current = error, depth = 0; current && depth < 5; current = asFailure(current).cause, depth++) {
    if (current instanceof Refusal) return current;
  }
  return undefined;
}

function isOutOfCredit(error: unknown): boolean {
  const { message } = asFailure(error);
  return (
    /insufficient_quota|billing/.test(kindOf(error)) || /credit balance|out of credit/i.test(String(message))
  );
}

/** Trying again can help: the provider is busy, or asks to slow down. */
export function isBusy(error: unknown): boolean {
  if (isOutOfCredit(error)) return false;
  const { status } = asFailure(error);
  return status === 429 || status === 503 || status === 529 || /overloaded|rate_limit/.test(kindOf(error));
}

/** What the provider asks for, in milliseconds. */
export function waitFor(error: unknown): number | undefined {
  const { headers } = asFailure(error);
  const seconds = headers instanceof Headers ? Number(headers.get("retry-after") ?? Number.NaN) : Number.NaN;
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

export function whyFailed(error: unknown, label: string, model: string): Problem {
  const refusal = refusalIn(error);
  if (refusal) return { problem: refusal.message, ...(refusal.fix ? { fix: refusal.fix } : {}) };
  if (isOutOfCredit(error)) {
    return {
      problem: `The account behind your ${label} key has no credit left.`,
      fix: "Add credit at the provider, then try again.",
    };
  }
  if (isBusy(error)) return { problem: `${label} is busy right now.`, fix: "Try again in a minute." };
  const { status } = asFailure(error);
  if (status === 401 || status === 403) {
    return { problem: `${label} does not accept your key.`, fix: "Add a new key in the settings." };
  }
  if (status === 404) {
    return {
      problem: `${label} has no model named ${model} for your key.`,
      fix: "Choose another model in the settings.",
    };
  }
  if (typeof status === "number" && status >= 400 && status < 500) {
    return {
      problem: `${label} did not accept the request (${status}).`,
      fix: "Choose another model in the settings, or try again.",
    };
  }
  if (typeof status === "number")
    return { problem: `${label} has a problem on its side (${status}).`, fix: "Try again in a minute." };
  return {
    problem: `${label} could not be reached, or the connection broke.`,
    fix: "Check your internet connection, then try again.",
  };
}

/** `undefined` when the model ended as it should. */
export function whyCutShort(ended: ModelTurn["ended"], label: string): Problem | undefined {
  if (ended === "declined") {
    return {
      problem: `${label} declined to work on this remark.`,
      fix: "Say it in other words, or choose another AI.",
    };
  }
  if (ended === "cut")
    return {
      problem: `${label} reached its limit before it was done.`,
      fix: "Try again with a shorter remark.",
    };
  return undefined;
}
