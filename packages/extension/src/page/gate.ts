/** The listeners that are there from the first moment of a document, so that no page script can come before them. */

/** What a click is made of. Swallowed while pointing. */
export const PRESSES = new Set([
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "click",
  "dblclick",
  "auxclick",
  "contextmenu",
  "dragstart",
  "selectstart",
]);

const HEARD = [
  ...PRESSES,
  "pointermove",
  "keydown",
  "keyup",
  "input",
  "change",
  "submit",
  "blur",
  "toggle",
  "fullscreenchange",
  "message",
  "pagehide",
];

export type Listener = (event: Event) => void;

/** While the session is off every one of them returns on its first line, and nothing else of the layer exists. */
export class Gate {
  #listener: Listener | undefined;

  /** Adding the same listener twice does nothing, so this also repairs what `document.open()` removed. */
  arm(): void {
    for (const type of HEARD) addEventListener(type, this.#hear, { capture: true, passive: false });
  }

  open(listener: Listener): void {
    this.#listener = listener;
  }

  close(): void {
    this.#listener = undefined;
  }

  readonly #hear = (event: Event): void => {
    // Events made by scripts are never the person's.
    if (this.#listener && event.isTrusted) this.#listener(event);
  };
}
