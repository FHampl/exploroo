/** Plays a recorded session against a hub, by whatever line it is reached, and says where it answered otherwise. */
import { FromHub, FromSurface } from "@exploroo/protocol";

/** A part of a message. Objects are compared by the fields they name, and texts may be patterns. */
export type Like =
  RegExp | string | number | boolean | null | readonly Like[] | { readonly [name: string]: Like };

export type Beat =
  | { send: FromSurface }
  /** A message like this arrives now or has arrived since the last `hear`. */
  | { hear: Like }
  /** Answers the newest need of the hub. Its id is filled in. */
  | { answer: Extract<FromSurface, { type: "evidence" }> }
  /** The person approves the draft with this title, as it was shown last. */
  | { approve: string }
  /** No message like this has come in the whole session. */
  | { never: Like };

export interface Recorded {
  name: string;
  about: string;
  beats: readonly Beat[];
}

/** The line to a hub: the same whether it is a process, a socket or an object in memory. */
export interface HubLine {
  send(message: FromSurface): void;
  /** Everything the hub has said so far. */
  readonly heard: readonly unknown[];
}

export function isLike(value: unknown, like: Like): boolean {
  if (like instanceof RegExp) return typeof value === "string" && like.test(value);
  if (typeof like !== "object" || like === null) return value === like;
  if (typeof value !== "object" || value === null) return false;
  return Object.entries(like).every(([name, inner]) => isLike(value[name as keyof typeof value], inner));
}

const show = (like: Like) =>
  JSON.stringify(like, (_name, value: unknown) => (value instanceof RegExp ? String(value) : value));

async function until<T>(look: () => T | undefined, ms: number): Promise<T | undefined> {
  for (const end = Date.now() + ms; ; ) {
    const found = look();
    if (found !== undefined || Date.now() > end) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function draftNamed(heard: readonly unknown[], title: string) {
  for (const one of heard.toReversed()) {
    const { data } = FromHub.safeParse(one);
    if (data?.type === "draft" && data.draft.text.title === title) return data.draft;
  }
  return undefined;
}

class Player {
  readonly #line: HubLine;
  readonly #waitMs: number;
  #from = 0;

  constructor(line: HubLine, waitMs: number) {
    this.#line = line;
    this.#waitMs = waitMs;
  }

  /** Gives the problem, when there is one. */
  async play(beat: Beat): Promise<string | undefined> {
    if ("hear" in beat) return this.#hear(beat.hear);
    if ("approve" in beat) return this.#approve(beat.approve);
    if ("never" in beat)
      return this.#line.heard.some((one) => isLike(one, beat.never)) ? "It came." : undefined;
    if ("answer" in beat) return this.#answer(beat.answer);
    this.#line.send(FromSurface.parse(beat.send));
    return undefined;
  }

  async #hear(like: Like): Promise<string | undefined> {
    const { heard } = this.#line;
    const seen = () => {
      const at = heard.findIndex((one, index) => index >= this.#from && isLike(one, like));
      return at < 0 ? undefined : at;
    };
    const at = await until(seen, this.#waitMs);
    if (at === undefined) return `Heard instead: ${JSON.stringify(heard.slice(this.#from)).slice(0, 1500)}`;
    this.#from = at;
    return undefined;
  }

  #answer(evidence: FromSurface): string | undefined {
    const need = this.#line.heard.findLast((one) => isLike(one, { type: "need" }));
    if (!need) return "The hub asked for nothing.";
    const { id: needId } = need as { id: string };
    this.#line.send(FromSurface.parse({ ...evidence, needId }));
    return undefined;
  }

  async #approve(title: string): Promise<string | undefined> {
    const draft = await until(() => draftNamed(this.#line.heard, title), this.#waitMs);
    if (!draft) return "There is no such draft.";
    const { id, fingerprint } = draft;
    this.#line.send({ type: "decision", action: "approve", drafts: [{ id, fingerprint }] });
    return undefined;
  }
}

/** Gives the first problem in words, or nothing when the hub conforms. */
export async function replay(
  { beats }: Recorded,
  line: HubLine,
  waitMs = 20_000,
): Promise<string | undefined> {
  const player = new Player(line, waitMs);
  for (const [index, beat] of beats.entries()) {
    const problem = await player.play(beat);
    if (problem) return `Beat ${index + 1}, ${show(beat as Like)}: ${problem}`;
  }
  const broken = line.heard.map((one) => FromHub.safeParse(one)).find(({ success }) => !success);
  return broken ? `The hub sent what the protocol does not know: ${broken.error?.message}` : undefined;
}
