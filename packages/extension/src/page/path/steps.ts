/** Turns what the person does in the app into steps: clicked, changed, submitted. Never with a value. */
import type { Step } from "@exploroo/protocol";
import { nameOf } from "../describe/name.js";
import { roleOf } from "../describe/role.js";
import { shortLabel } from "../describe/target.js";
import { visibleText } from "../describe/text.js";
import { closest, INTERACTIVE } from "../dom/tree.js";
import { isControl, isValueField } from "../redact/fields.js";
import type { NewStep } from "./journal.js";

const SUBMITS = "button:not([type=button],[type=reset]),input[type=submit],input[type=image]";

function targetOf(element: Element): NonNullable<Step["target"]> {
  const role = roleOf(element);
  const name = nameOf(element, role) || visibleText(element, 100);
  const isPlain = role === "generic" || role === "paragraph";
  return { role: isPlain ? (shortLabel(element).split(" ")[0] ?? "area") : role, name };
}

/** The element itself and not the shadow host the event was retargeted to. */
function targetIn(event: Event): Element | undefined {
  const [first] = event.composedPath();
  const node = first ?? event.target;
  if (node instanceof Element) return node;
  return node instanceof Text ? (node.parentElement ?? undefined) : undefined;
}

export class Steps {
  readonly #record: (step: NewStep) => void;
  /** The field Enter was just pressed in, until it is known whether a form has taken it. */
  #entered: Element | undefined;
  /** The free text that is being written, so that one stretch of typing is one step. */
  #writing: Element | undefined;
  #clicked: Element | undefined;

  constructor(record: (step: NewStep) => void) {
    this.#record = record;
  }

  see(event: Event): void {
    const element = targetIn(event);
    if (!element) return;
    if (event.type === "click") this.#click(element, event as MouseEvent);
    else if (event.type === "change") this.#changed(element);
    else if (event.type === "input") this.#written(element);
    else if (event.type === "submit") this.#submitted(element, (event as SubmitEvent).submitter);
    else if (event.type === "keydown") this.#pressed(element, event as KeyboardEvent);
  }

  #click(at: Element, event: MouseEvent): void {
    const element = closest(at, INTERACTIVE) ?? at;
    // A click into a field says nothing, and a tick arrives as a change.
    if (isValueField(element) || closest(at, "label")?.querySelector("input,select,textarea")) return;
    // Enter in a field makes the browser click the form's button. The person did not.
    if (this.#entered && event.detail === 0 && element.matches(SUBMITS)) return;
    this.#clicked = element;
    setTimeout(() => {
      this.#clicked = undefined;
    });
    this.#note({ kind: "click", target: targetOf(element) });
  }

  #changed(element: Element): void {
    if (isControl(element)) this.#note({ kind: "change", target: targetOf(element) });
  }

  /** Fields report `change`. Free text on a page never does. */
  #written(element: Element): void {
    if (!(element instanceof HTMLElement) || !element.isContentEditable || element === this.#writing) return;
    this.#note({ kind: "change", target: targetOf(element) });
    this.#writing = element;
  }

  #submitted(form: Element, submitter: Element | null): void {
    const field = this.#entered;
    this.#entered = undefined;
    // The click on the button has said it already.
    if (submitter && submitter === this.#clicked) return;
    const name = nameOf(form) || (submitter ? nameOf(submitter) : "") || (field ? nameOf(field) : "");
    this.#note({ kind: "submit", target: { role: "form", name } });
  }

  #pressed(element: Element, event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.isComposing || event.repeat || !element.matches("input")) return;
    this.#entered = element;
    setTimeout(() => {
      if (this.#entered === element) this.#note({ kind: "submit", target: targetOf(element) });
      this.#entered = undefined;
    });
  }

  #note(step: NewStep): void {
    this.#writing = undefined;
    this.#record(step);
  }
}
