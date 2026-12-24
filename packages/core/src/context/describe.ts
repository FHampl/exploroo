/** Says a step, a problem and a marked element in few words, with everything from the app marked as data. */
import type { Mark, Step, Target, Trouble } from "@exploroo/protocol";
import type { Facts } from "./as-data.js";

const ACTIONS: Record<Step["kind"], string> = {
  open: "opened",
  navigate: "went to",
  click: "clicked",
  change: "changed",
  submit: "submitted",
};

const HOW: Record<Mark["how"], string> = {
  picked: "",
  drawn: " (drawn around)",
  rested: " (not clicked)",
};

/** The address without its query and fragment (CTX-1.a). */
export function bareAddress(address: string): string {
  return address.replace(/[?#].*$/s, "");
}

/** One plain word can stand alone. Anything longer came from the page and is marked. */
function roleOf(role: string, facts: Facts): string {
  if (/^[a-z]{1,20}$/i.test(role)) return role;
  return role.trim() ? facts.data("", role, 4) : "element";
}

function nameOf(name: string, facts: Facts, max: number): string {
  return facts.plain(name) ? facts.data("", name, max) : "without a name";
}

export function describeStep(step: Step, facts: Facts, max: number): string {
  const action = ACTIONS[step.kind];
  if (step.kind === "open" || step.kind === "navigate") {
    return `${action} ${facts.data("", step.place.title.trim() || bareAddress(step.place.address), max)}`;
  }
  if (!step.target) return action;
  return `${action} ${roleOf(step.target.role, facts)} ${nameOf(step.target.name, facts, max)}`;
}

export function describeTrouble(trouble: Trouble, facts: Facts, max: number): string {
  const address = trouble.address ? bareAddress(trouble.address) : "";
  if (trouble.kind === "request") {
    const method = /^[A-Z]{1,10}$/i.test(trouble.method ?? "") ? `${trouble.method} ` : "";
    const outcome = trouble.status ? `answered ${trouble.status}` : "failed";
    return `request ${method}${facts.data("", address, max)} ${outcome} ${facts.data("", trouble.message, max)}`;
  }
  const what = trouble.kind === "uncaught" ? "uncaught error" : "console error";
  return `${what} ${facts.data("", trouble.message, max)}${address ? ` in ${facts.data("", address, max)}` : ""}`;
}

/** How long before `now`, in words a person would use. */
export function ago(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 120) return `${seconds} s earlier`;
  const minutes = Math.round(seconds / 60);
  return minutes < 120 ? `${minutes} min earlier` : `${Math.round(minutes / 60)} h earlier`;
}

export interface MarkLimits {
  name: number;
  selector: number;
  state: number;
  around: number;
  position: boolean;
}

const whole = (value: number) => Math.round(Math.max(-99_999, Math.min(99_999, value)));

export function describeBox({ box }: Target): string {
  return `at ${whole(box.x)},${whole(box.y)} size ${whole(box.width)}x${whole(box.height)}`;
}

export function describeAround(target: Target, facts: Facts, max: number): string[] {
  const { heading, landmark, label, neighbours } = target.around ?? {};
  const rows: [string, string | undefined][] = [
    ["label", label],
    ["under heading", heading],
    ["in", landmark],
    ["beside", neighbours?.join(", ")],
  ];
  return rows.flatMap(([name, text]) => (text?.trim() && max > 0 ? [facts.data(name, text, max)] : []));
}

export function describeMark(mark: Mark, facts: Facts, limits: MarkLimits): string {
  const { target } = mark;
  const role = target.kind === "region" && !target.role ? "region" : roleOf(target.role, facts);
  const parts = [`[${mark.number}]${HOW[mark.how]} ${role} ${nameOf(target.name, facts, limits.name)}`];
  if (target.selector && limits.selector > 0)
    parts.push(facts.data("selector", target.selector, limits.selector));
  if (target.state.length > 0 && limits.state > 0) {
    parts.push(facts.data("state", target.state.join(", "), limits.state));
  }
  if (limits.position) parts.push(describeBox(target));
  parts.push(...describeAround(target, facts, limits.around));
  return parts.join(", ");
}
