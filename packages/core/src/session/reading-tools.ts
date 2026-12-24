/** The five tools that only read: the path, the errors, a mark, the page's outline and a picture. */
import type { Abilities, ToolInput } from "@exploroo/protocol";
import { answerRead, type ReadContext } from "../context/answers.js";
import { asData } from "../context/as-data.js";
import type { SurfaceEye, ToolAnswer } from "../ports.js";
import type { Journey } from "./journey.js";
import { safeTarget } from "./mask-intake.js";
import type { Shared } from "./shared.js";
import { allMarks, surfaceMark, type Thread, wholeRemark } from "./threads.js";
import { TELLS } from "./words.js";

export interface ReadingParts {
  journey: Journey;
  eye: SurfaceEye;
  abilities(): Abilities;
  thread(remarkId: string): Thread | undefined;
}

const refuse = (text: string): ToolAnswer => ({ ok: false, text });

export class ReadingTools {
  readonly #shared: Shared;
  readonly #parts: ReadingParts;

  constructor(shared: Shared, parts: ReadingParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  journey(input: ToolInput<"get_journey">): ToolAnswer {
    return answerRead("get_journey", input, this.#context());
  }

  errors(input: ToolInput<"get_errors">): ToolAnswer {
    return answerRead("get_errors", input, this.#context());
  }

  /** Asks the surface how the element is now. Without an answer the AI gets it as it was when marked. */
  async element(input: ToolInput<"get_element">): Promise<ToolAnswer> {
    const thread = this.#parts.thread(input.remarkId);
    const asked = thread && surfaceMark(thread, input.mark);
    if (!thread || !asked) {
      return answerRead("get_element", input, {
        ...this.#context(),
        ...(thread && { remark: wholeRemark(thread) }),
      });
    }
    const evidence = await this.#parts.eye.need({ kind: "element", ...asked });
    const own = this.#shared.settings().privacy.mask;
    return answerRead("get_element", input, {
      ...this.#context(),
      remark: wholeRemark(thread),
      ...(evidence.kind === "element" ? { element: safeTarget(evidence.target, own) } : {}),
      ...(evidence.kind === "missing" ? { missing: evidence.reason } : {}),
    });
  }

  async outline(input: ToolInput<"get_page_outline">): Promise<ToolAnswer> {
    const context = this.#context();
    if (!context.abilities.outline) return answerRead("get_page_outline", input, context);
    const evidence = await this.#parts.eye.need({ kind: "outline" });
    return answerRead("get_page_outline", input, {
      ...context,
      ...(evidence.kind === "outline" ? { outline: evidence.outline } : {}),
      ...(evidence.kind === "missing" ? { missing: evidence.reason } : {}),
    });
  }

  /** The picture comes masked from the surface. The hub passes it on and keeps no copy. */
  async screenshot({ remarkId, mark, longSide }: ToolInput<"get_screenshot">): Promise<ToolAnswer> {
    if (!this.#parts.abilities().picture) return refuse(TELLS.noPictures);
    const thread = this.#parts.thread(remarkId);
    if (!thread) return refuse(TELLS.noRemark);
    const asked = mark === undefined ? { remarkId: thread.said[0]?.surfaceId } : surfaceMark(thread, mark);
    if (!asked) return refuse(TELLS.marks(allMarks(thread).map(({ number }) => number)));
    const evidence = await this.#parts.eye.need({ kind: "picture", longSide, ...asked });
    if (evidence.kind !== "picture") {
      const reason = evidence.kind === "missing" ? evidence.reason : "no picture came";
      return refuse(asData("No picture could be taken:", reason));
    }
    const { format, data, width, height } = evidence;
    const what = mark === undefined ? "the visible page" : `mark [${mark}]`;
    return { ok: true, text: TELLS.pictureOf(what), picture: { format, data, width, height } };
  }

  #context(): ReadContext {
    return {
      log: this.#parts.journey.log,
      abilities: this.#parts.abilities(),
      now: this.#shared.ports.clock.now(),
      mask: this.#shared.settings().privacy.mask,
    };
  }
}
