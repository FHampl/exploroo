/** When a remark may change a waiting draft, and the way back when it changed the wrong one (ISS-5.a). */
import type { Draft, DraftText } from "@exploroo/protocol";
import { factsWith } from "../context/as-data.js";
import { sameJson } from "../policy/same-json.js";
import type { Shared } from "./shared.js";
import type { Thread } from "./threads.js";
import { SAYS, TELLS } from "./words.js";

const MOST_KEPT = 50;
/** Enough for a draft of the longest texts. */
const TEXT_TOKENS = 6000;

type Written = Pick<Draft, "id" | "text">;

interface Known {
  text: DraftText;
  by: object | undefined;
}

function keep<T>(map: Map<string, T>, id: string, value: T): void {
  map.delete(id);
  map.set(id, value);
  const [oldest] = map.keys();
  if (map.size > MOST_KEPT && oldest !== undefined) map.delete(oldest);
}

export class Rewrites {
  readonly #shared: Shared;
  /** The text of each draft as an AI wrote or read it last. */
  readonly #known = new Map<string, Known>();
  /** By the id of the change: the draft as it was before. */
  readonly #before = new Map<string, Draft>();

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  /**
   * An AI that has not seen the text as it is now gets it first, or it would write over what the person edited.
   * The new text needs an approval of its own in any case.
   */
  readFirst(draft: Draft, { id, corrects, knownBy }: Thread): string | undefined {
    if (draft.remarkIds.includes(id) || corrects === draft.id) return undefined;
    const known = this.#known.get(draft.id);
    if (known && known.by === knownBy && sameJson(known.text, draft.text)) return undefined;
    this.#knows(draft, knownBy);
    const { data } = factsWith(this.#shared.settings().privacy.mask);
    return TELLS.readFirst(data("Its text now", JSON.stringify(draft.text), TEXT_TOKENS));
  }

  /** The AI handed in this text. `before` is the draft that it changed. */
  taken(after: Written, thread: Thread | undefined, before: Draft | undefined): void {
    this.#knows(after, thread?.knownBy);
    if (before && thread && !before.remarkIds.includes(thread.id)) this.#tell(before, after, thread.id);
  }

  #knows({ id, text }: Written, by: object | undefined): void {
    keep(this.#known, id, { text, by });
  }

  /** Says in the conversation which draft changed, because it may not be the one in view. */
  #tell(before: Draft, after: Written, remarkId: string): void {
    const changeId = this.#shared.ports.clock.id("rewrite");
    keep(this.#before, changeId, before);
    const what = SAYS.draft.named(after.text.title);
    const text = SAYS.draft.rewritten(what);
    this.#shared.talk.exploroo({ id: changeId, remarkId, text, undo: { changeId, what } });
  }

  /** The draft to put back, once. */
  takeBefore(changeId: string): Draft | undefined {
    const before = this.#before.get(changeId);
    this.#before.delete(changeId);
    return before;
  }

  forget(): void {
    this.#known.clear();
    this.#before.clear();
  }
}
