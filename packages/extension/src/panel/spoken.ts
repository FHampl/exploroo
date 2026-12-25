/** Carries out a spoken order as if the button had been pressed, on the draft that was open when the words began. */
import type { Draft, FromHub, OrderMessage } from "@exploroo/protocol";
import { approve, dismiss, openDraft } from "./actions.js";
import { canApproveUnopened, isReady } from "./first-look.js";
import type { Store } from "./store.js";

/** What was on screen at the first word, so that a draft that comes while the person talks is not meant (TLK-8.c). */
interface Shown {
  open: Draft | undefined;
  /** What the button for all would have approved. */
  all: readonly Draft[];
}

const MOST_KEPT = 20;

type Why = "not-shown" | "changed" | "not-ready";

function pass(store: Store, why: Why): void {
  store.link.send({ type: "decision", action: "pass", why });
}

const nowOf = (store: Store, { id }: Draft) => store.drafts.value.find((draft) => draft.id === id);

/** The person goes on with the next one without touching anything. */
function openAfter(store: Store, place: number): void {
  const left = store.drafts.value.filter((draft) => isReady(store, draft));
  const next = left.find((draft) => store.drafts.value.indexOf(draft) >= place) ?? left[0];
  if (next) openDraft(store, next.id);
}

/** Why the button for this draft would not work now. */
function hindrance(store: Store, shown: Draft | undefined): Why | undefined {
  const now = shown && nowOf(store, shown);
  if (!shown) return "not-shown";
  if (!now || !isReady(store, now) || store.editingId.value === now.id) return "not-ready";
  return now.fingerprint !== shown.fingerprint || store.held.value.has(now.id) ? "changed" : undefined;
}

function decideOne(store: Store, shown: Draft | undefined, order: "approve" | "dismiss"): void {
  const why = hindrance(store, shown);
  if (!shown || why) {
    pass(store, why ?? "not-shown");
    return;
  }
  const place = store.drafts.value.findIndex(({ id }) => id === shown.id);
  if (order === "approve") approve(store, [shown], true);
  else dismiss(store, [shown.id], true);
  openAfter(store, place);
}

function approveShown(store: Store, all: readonly Draft[]): void {
  const same = all.filter((shown) => !hindrance(store, shown));
  if (same.length === 0) {
    pass(store, all.length === 0 ? "not-shown" : "changed");
    return;
  }
  approve(store, same, true);
  openAfter(store, 0);
}

function move(store: Store, step: 1 | -1): void {
  const drafts = store.drafts.value;
  const at = drafts.findIndex(({ id }) => id === store.selectedId.value);
  const start = at < 0 && step < 0 ? 0 : at;
  const next = drafts[(start + step + drafts.length) % drafts.length];
  if (next) openDraft(store, next.id);
}

function obey(store: Store, { order }: OrderMessage, shown: Shown | undefined): void {
  if (order === "next") move(store, 1);
  else if (order === "previous") move(store, -1);
  else if (order === "approve-all") approveShown(store, shown?.all ?? []);
  else decideOne(store, shown?.open, order);
}

/** Follows the hub beside the store, which has taken each message before. */
export function followOrders(store: Store): void {
  const shown = new Map<string, Shown>();
  const note = (saidId: string) => {
    if (shown.has(saidId)) return;
    const isOpen = store.screen.value === "session" && !store.chosen.value;
    const all = store.drafts.value.filter((draft) => canApproveUnopened(store, draft));
    shown.set(saidId, { open: isOpen ? store.selected.value : undefined, all });
    const [oldest] = shown.keys();
    if (shown.size > MOST_KEPT && oldest !== undefined) shown.delete(oldest);
  };
  store.link.onMessage((message: FromHub) => {
    if (message.type === "reply" && message.from === "you") note(message.id);
    if (message.type === "order") obey(store, message, shown.get(message.saidId));
  });
}
