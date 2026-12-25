/** Decisions the hub has not answered. After a new start each is made once more, if it still means the same thing. */
import type { AskMessage, Decision, Draft, FromHub, ReplyMessage } from "@exploroo/protocol";

export interface DecisionWork {
  send(decision: Decision): void;
  /** One plain line for the panels. */
  tell(reply: ReplyMessage): void;
}

/** What a decision was about, as the person saw it. */
interface Open {
  decision: Decision;
  /** Drafts by id, with the fingerprint each had. */
  prints: Map<string, string>;
  /** Drafts the hub has shown again, unchanged, on the connection of now. */
  back: Set<string>;
  /** The question, word for word. */
  ask?: { id: string; words: string | undefined };
  connection: number;
  /** Made twice already, or too long ago. Then it can only be told. */
  isOver: boolean;
  /** The same for everything clicked at once, so that it is said once. */
  lineId: string;
  timer: ReturnType<typeof setTimeout>;
}

/** Later the person has gone on, and an issue that appears by itself would surprise. */
const WITHIN_MS = 30_000;
/** A hub that has started again shows its drafts within this time. */
const SHOWN_WITHIN_MS = 10_000;
const RESTARTED = "Exploroo had to start again just after your click";
const LINES = {
  waiting: `${RESTARTED}, so your approval was not carried out. The draft is waiting for you again.`,
  gone: `${RESTARTED}, and the draft is not here any more. Check your issues before you report it again.`,
  other: `${RESTARTED}, so it was not carried out. Nothing was sent.`,
};

/** Never one that was on its way: whether that call arrived is for the person to find out (ISS-5.d). */
const isUntouched = ({ status }: Draft) => status === "waiting" || status === "failed";
const wordsOf = (ask: AskMessage) => JSON.stringify(ask);

/** Each draft is approved and dismissed on its own, so one that has changed does not hold up the others. */
function partsOf(decision: Decision): Decision[] {
  if (decision.action === "approve")
    return decision.drafts.map((draft) => ({ ...decision, drafts: [draft] }));
  if (decision.action === "dismiss") return decision.draftIds.map((id) => ({ ...decision, draftIds: [id] }));
  return ["edit", "merge", "answer"].includes(decision.action) ? [decision] : [];
}

export class Decisions {
  readonly #work: DecisionWork;
  readonly #open = new Set<Open>();
  readonly #prints = new Map<string, string>();
  readonly #asks = new Map<string, string>();
  /** Grows whenever the line breaks or is there again, so that an answer is known to come from the same hub. */
  #connection = 0;
  #isConnected = false;

  constructor(work: DecisionWork) {
    this.#work = work;
  }

  /** The person has clicked. Whether the hub hears it is not known yet. */
  made(decision: Decision): void {
    const lineId = `click-${crypto.randomUUID()}`;
    for (const part of partsOf(decision)) this.#keep(part, lineId);
  }

  connected(): void {
    this.#connection += 1;
    this.#isConnected = true;
    for (const open of this.#open) {
      open.back.clear();
      if (open.isOver) this.#tellSoon(open);
    }
  }

  lost(): void {
    this.#connection += 1;
    this.#isConnected = false;
  }

  heard(message: FromHub): void {
    if (message.type === "draft") this.#draft(message.draft);
    else if (message.type === "ask") this.#ask(message);
  }

  #keep(decision: Decision, lineId: string): void {
    const prints = this.#printsFor(decision);
    const timer = setTimeout(() => this.#late(open), WITHIN_MS);
    const open: Open = {
      decision,
      prints,
      back: new Set(),
      connection: this.#connection,
      isOver: false,
      lineId,
      timer,
      ...(decision.action === "answer" && {
        ask: { id: decision.askId, words: this.#asks.get(decision.askId) },
      }),
    };
    this.#open.add(open);
  }

  /** An approval names what was on screen. For the rest it is what the hub said last. */
  #printsFor(decision: Decision): Map<string, string> {
    if (decision.action === "approve")
      return new Map(decision.drafts.map(({ id, fingerprint }) => [id, fingerprint]));
    const ids =
      decision.action === "edit" ? [decision.draftId] : "draftIds" in decision ? decision.draftIds : [];
    return new Map(ids.map((id) => [id, this.#prints.get(id) ?? ""]));
  }

  #draft(draft: Draft): void {
    const isNews = draft.status === "waiting" && this.#prints.get(draft.id) !== draft.fingerprint;
    this.#prints.set(draft.id, draft.fingerprint);
    for (const open of this.#open)
      if (open.prints.has(draft.id) && !(isNews && this.#hasCrossed(open))) this.#compare(open, draft);
  }

  /**
   * Something was added to the draft while the click was on its way. That is no answer: a hub that refuses shows the
   * draft as it was, and one that carries it out gives it another status. An edit and a merge do change the draft.
   */
  #hasCrossed({ connection, decision }: Open): boolean {
    return (
      connection === this.#connection && (decision.action === "approve" || decision.action === "dismiss")
    );
  }

  #compare(open: Open, draft: Draft): void {
    const { id, fingerprint, status } = draft;
    // No answer yet. The hub notes on disk that a draft is on its way before the call leaves, so one that comes back
    // as waiting was never sent, whatever was said about it before.
    if (status === "sending" && open.decision.action === "approve") return;
    // The same hub has answered, or the call has left.
    if (open.connection === this.#connection || !isUntouched(draft)) this.#settle(open);
    else if (open.isOver || open.prints.get(id) !== fingerprint) this.#giveUp(open, LINES.waiting);
    else if (open.back.add(id).size === open.prints.size) this.#repeat(open);
  }

  #ask(ask: AskMessage): void {
    this.#asks.set(ask.id, wordsOf(ask));
    for (const open of this.#open) {
      if (open.ask?.id !== ask.id) continue;
      if (open.connection === this.#connection || !ask.open) this.#settle(open);
      else if (!open.isOver && open.ask.words === wordsOf(ask)) this.#repeat(open);
      else this.#giveUp(open);
    }
  }

  #repeat(open: Open): void {
    open.isOver = true;
    open.connection = this.#connection;
    this.#work.send(open.decision);
  }

  /** Only an answer proves that the hub has heard it. A line can be dead for long before the browser notices. */
  #late(open: Open): void {
    open.isOver = true;
    if (open.connection !== this.#connection && this.#isConnected) this.#tellSoon(open);
  }

  /** The draft itself may still show what has become of it. */
  #tellSoon(open: Open): void {
    clearTimeout(open.timer);
    open.timer = setTimeout(() => this.#giveUp(open, LINES.gone), SHOWN_WITHIN_MS);
  }

  #settle(open: Open): void {
    clearTimeout(open.timer);
    this.#open.delete(open);
  }

  #giveUp(open: Open, approval: string = LINES.waiting): void {
    this.#settle(open);
    this.#work.tell({
      type: "reply",
      from: "exploroo",
      id: open.lineId,
      text: open.decision.action === "approve" ? approval : LINES.other,
      final: true,
      aloud: false,
      problem: true,
    });
  }
}
