/** What a person can do in the panel, each as the one protocol message or browser call it stands for. */
import type { AskMessage, Decision, Draft, DraftText, SettingChange } from "@exploroo/protocol";
import { batch } from "@preact/signals";
import { canApproveUnopened } from "./first-look.js";
import { aboutOf, canAct, type Store, VOICE_INSTALL, without } from "./store.js";
import { WORDS } from "./words.js";

type Choice<A extends Decision["action"]> = Omit<Extract<Decision, { action: A }>, "type">;

/** Sends a decision once. What it touches stays busy until the hub answers, so a second click does nothing. */
function decide(
  store: Store,
  choice: { [A in Decision["action"]]: Choice<A> }[Decision["action"]],
  ids: string[],
): boolean {
  const isBusy = ids.some((id) => store.busy.value.has(id));
  if (!canAct(store) || isBusy) return false;
  store.busy.value = new Set([...store.busy.value, ...ids]);
  store.link.send({ type: "decision", ...choice } as Decision);
  return true;
}

function leaveDesk(store: Store): void {
  store.selectedId.value = undefined;
  store.editingId.value = undefined;
  store.chosen.value = undefined;
}

/** The protocol takes this many approvals in one message. */
const MOST_AT_ONCE = 50;

/** Each approval names the fingerprint of the draft exactly as it was shown. */
export function approve(store: Store, shown: readonly Draft[]): void {
  const drafts = shown.slice(0, MOST_AT_ONCE).map(({ id, fingerprint }) => ({ id, fingerprint }));
  if (drafts.length === 0) return;
  batch(() => {
    if (
      decide(
        store,
        { action: "approve", drafts },
        drafts.map(({ id }) => id),
      )
    )
      leaveDesk(store);
  });
}

export function dismiss(store: Store, draftIds: string[]): void {
  if (draftIds.length === 0) return;
  batch(() => {
    if (decide(store, { action: "dismiss", draftIds }, draftIds)) leaveDesk(store);
  });
}

export function merge(store: Store, draftIds: string[]): void {
  if (draftIds.length < 2) return;
  batch(() => {
    if (decide(store, { action: "merge", draftIds }, draftIds)) leaveDesk(store);
  });
}

export function edit(store: Store, draft: Draft, text: DraftText): void {
  const isSame = JSON.stringify(text) === JSON.stringify(draft.text);
  if (isSame || decide(store, { action: "edit", draftId: draft.id, text }, [draft.id])) {
    store.editingId.value = undefined;
  }
}

export function answerAsk(store: Store, ask: AskMessage, allow: boolean): void {
  decide(store, { action: "answer", askId: ask.id, allow }, [ask.id]);
}

export function change(store: Store, changes: SettingChange[]): void {
  if (changes.length > 0) decide(store, { action: "change", changes }, []);
}

export function undo(store: Store, changeId: string): void {
  decide(store, { action: "undo", changeId }, [changeId]);
}

export function retry(store: Store, replyId: string, remarkId: string): void {
  decide(store, { action: "retry", remarkId }, [replyId]);
}

export function choose(store: Store, id: string, isChosen: boolean): void {
  const chosen = store.chosen.value ?? new Set<string>();
  store.chosen.value = isChosen ? new Set([...chosen, id]) : without(chosen, id);
}

/** Opens a draft on the desk. A typed remark now corrects it again. */
export function openDraft(store: Store, id: string): void {
  batch(() => {
    store.selectedId.value = id;
    store.editingId.value = undefined;
    store.isNewRemark.value = false;
  });
}

export function approveAll(store: Store): void {
  approve(
    store,
    store.drafts.value.filter((draft) => canApproveUnopened(store, draft)),
  );
}

export function installVoice(store: Store): void {
  decide(store, { action: "install-voice" }, [VOICE_INSTALL]);
}

export async function start(store: Store): Promise<void> {
  store.notice.value = "";
  store.isStarting.value = true;
  const result = await store.host.startSession();
  store.isStarting.value = false;
  if (result === "refused") store.notice.value = WORDS.off.refused;
  if (result === "not-here") store.notice.value = WORDS.off.notHere;
}

/** Sends the typed remark as a begin, its marks and an end. */
export function sendTyped(store: Store): void {
  const text = store.typed.value.trim();
  const page = store.page.value ?? store.lastPage.value;
  if (!text || !canAct(store)) return;
  if (!page) {
    store.notice.value = WORDS.input.noPage;
    return;
  }
  const capture = store.capture.value;
  const id = crypto.randomUUID();
  const about = aboutOf(store);
  const at = capture?.startedAt ?? Date.now();
  store.link.send({ type: "remark", id, phase: "begin", mode: "text", at, ...page, ...(about && { about }) });
  for (const mark of capture?.marks ?? []) store.link.send({ type: "remark", id, phase: "mark", mark });
  store.link.send({ type: "remark", id, phase: "end", at: Date.now(), text });
  clearTyped(store);
}

export function clearTyped(store: Store): void {
  batch(() => {
    store.typed.value = "";
    store.notice.value = "";
    store.isNewRemark.value = false;
    store.caret.at = 0;
  });
  store.host.clearMarks();
}

export function removeMark(store: Store, number: number): void {
  store.typed.value = store.typed.value.replaceAll(new RegExp(`\\[${number}\\] ?`, "g"), "");
  store.host.removeMark(number);
}
