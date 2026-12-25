/** The line to the worker. Everything that leaves the page leaves here. */
import type { Answers, FromPage } from "../wire/from-page.js";
import { readMarkAnswer, readState, readToPage } from "../wire/guard.js";
import type { PageAnswers, ToPage } from "../wire/to-page.js";

type Answer = PageAnswers[keyof PageAnswers] | undefined;
type Asked = { here: Extract<FromPage, { type: "here" }>; mark: Extract<FromPage, { type: "mark" }> };

/** Undefined once the extension was updated or removed under this page. */
const isAlive = () => chrome.runtime?.id !== undefined;

export class Link {
  readonly #onLost: () => void;

  constructor(onLost: () => void) {
    this.#onLost = onLost;
  }

  /** Notices the end also when there is nothing to say. A newer copy of the layer may already be on its way. */
  check(): boolean {
    if (isAlive()) return true;
    this.#onLost();
    return false;
  }

  listen(answer: (message: ToPage) => Answer | Promise<Answer>): void {
    chrome.runtime.onMessage.addListener((raw, _sender, reply) => {
      const message = readToPage(raw);
      const answered = message && answer(message);
      if (answered instanceof Promise) {
        void answered.then(reply);
        // Keeps the line open until then.
        return true;
      }
      if (answered !== undefined) reply(answered);
      return undefined;
    });
  }

  /** Resolves when the worker has answered, or cannot any more. */
  async tell(message: Exclude<FromPage, { type: "here" | "mark" }>): Promise<void> {
    await this.#send(message);
  }

  async here(message: Asked["here"]): Promise<Answers["here"]> {
    return readState(await this.#send(message));
  }

  async mark(message: Asked["mark"]): Promise<Answers["mark"]> {
    return readMarkAnswer(await this.#send(message));
  }

  /** A worker that does not answer counts as one that said no: the session is off, the mark gets no number. */
  async #send(message: FromPage): Promise<unknown> {
    if (!isAlive()) {
      this.#onLost();
      return undefined;
    }
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      if (!isAlive()) this.#onLost();
      return undefined;
    }
  }
}
