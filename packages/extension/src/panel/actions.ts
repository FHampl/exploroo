/** What a person can do in the panel, each as the one protocol message or browser call it stands for. */
import type {
  AskMessage,
  ConnectorSource,
  Decision,
  Draft,
  DraftText,
  SettingChange,
} from "@exploroo/protocol";
import { batch } from "@preact/signals";
import { covers } from "./coverage.js";
import { canApproveUnopened } from "./first-look.js";
import { forgetChange } from "./late-change.js";
import type { PageInfo } from "./link.js";
import {
  aboutOf,
  canAct,
  hasTypedWords,
  type Store,
  TEST_ISSUE,
  TRACKERS,
  VOICE_INSTALL,
  without,
} from "./store.js";
import { WORDS } from "./words.js";

type Choice<A extends Decision["action"]> = Omit<Extract<Decision, { action: A }>, "type">;

/** Long enough for any answer that names the decision. A refusal may come as a reply that does not. */
const LONGEST_WAIT_MS = 5000;
/** The AI may have to look at the tracker first. */
export const LOOK_MS = 95_000;

function endWaitLater(store: Store, ids: string[], longest: number): void {
  const wait = {};
  for (const id of ids) store.waits.set(id, wait);
  setTimeout(() => {
    const own = ids.filter((id) => store.waits.get(id) === wait);
    for (const id of own) store.waits.delete(id);
    const silent = own.filter((id) => store.busy.value.has(id));
    store.unanswered.value = new Set([...store.unanswered.value, ...silent]);
    store.busy.value = new Set([...store.busy.value].filter((id) => !own.includes(id)));
  }, longest);
}

/** Sends a decision once. What it touches stays busy until the hub answers or the wait ends, so a second click does nothing. */
export function decide(
  store: Store,
  choice: { [A in Decision["action"]]: Choice<A> }[Decision["action"]],
  ids: string[],
  longest = LONGEST_WAIT_MS,
): boolean {
  const isBusy = ids.some((id) => store.busy.value.has(id));
  if (!canAct(store) || isBusy) return false;
  store.busy.value = new Set([...store.busy.value, ...ids]);
  store.unanswered.value = new Set([...store.unanswered.value].filter((id) => !ids.includes(id)));
  if (ids.length > 0) endWaitLater(store, ids, longest);
  store.link.send({ type: "decision", ...choice } as Decision);
  return true;
}

function leaveDesk(store: Store): void {
  store.selectedId.value = undefined;
  store.correctingId.value = undefined;
  store.editingId.value = undefined;
  store.chosen.value = undefined;
}

/** The protocol takes this many approvals in one message. */
const MOST_AT_ONCE = 50;

/** Each approval names the fingerprint of the draft exactly as it was shown. One that has just changed holds it back. */
export function approve(store: Store, shown: readonly Draft[], isSpoken = false): void {
  const drafts = shown.slice(0, MOST_AT_ONCE).map(({ id, fingerprint }) => ({ id, fingerprint }));
  if (drafts.length === 0 || drafts.some(({ id }) => store.held.value.has(id))) return;
  batch(() => {
    if (
      decide(
        store,
        { action: "approve", drafts, ...(isSpoken && { spoken: true as const }) },
        drafts.map(({ id }) => id),
      )
    )
      leaveDesk(store);
  });
}

export function dismiss(store: Store, draftIds: string[], isSpoken = false): void {
  if (draftIds.length === 0) return;
  const spoken = isSpoken && { spoken: true as const };
  batch(() => {
    if (decide(store, { action: "dismiss", draftIds, ...spoken }, draftIds)) leaveDesk(store);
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
  if (!isSame) store.ownEdits.set(draft.id, JSON.stringify(text));
}

/** Values for what a tracker refused the issue over. They stay for every issue, and nothing is sent. */
export function fill(store: Store, { id }: Draft, values: Choice<"fill">["values"]): void {
  store.ownFills.add(id);
  decide(store, { action: "fill", draftId: id, values }, [id], LOOK_MS);
}

/** The test issue opens by itself once the hub has made it. */
export function testDestination(store: Store): void {
  decide(store, { action: "test-destination" }, [TEST_ISSUE]);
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

/** Throws away the remark that a problem had kept. */
export function forget(store: Store, replyId: string, remarkId: string): void {
  decide(store, { action: "forget", remarkId }, [replyId]);
}

export function choose(store: Store, id: string, isChosen: boolean): void {
  const chosen = store.chosen.value ?? new Set<string>();
  store.chosen.value = isChosen ? new Set([...chosen, id]) : without(chosen, id);
}

/** The person says that the typed remark is about the draft on the desk. */
export function correctDraft(store: Store): void {
  store.correctingId.value = store.selected.value?.id;
  store.isNewRemark.value = false;
}

/** The person says that the typed remark is about nothing that is open. */
export function sayNew(store: Store): void {
  store.correctingId.value = undefined;
  store.isNewRemark.value = true;
}

/** Opens a draft on the desk. The next typed remark corrects it, but one half typed already stays what it was. */
export function openDraft(store: Store, id: string): void {
  batch(() => {
    if (store.selectedId.value !== id) forgetChange(store, id);
    store.selectedId.value = id;
    store.editingId.value = undefined;
    if (!hasTypedWords(store)) correctDraft(store);
  });
}

export function approveAll(store: Store): void {
  approve(
    store,
    store.drafts.value.filter((draft) => canApproveUnopened(store, draft)),
  );
}

/** The hub opens the file it wrote. A browser cannot open one from this disk. */
export const openFile = (store: Store, draftId: string) =>
  void decide(store, { action: "open", draftId }, []);

/** The hub opens the folder in the system's own window. */
export const showPictures = (store: Store, draftId: string) =>
  void decide(store, { action: "show-pictures", draftId }, []);

export const installVoice = (store: Store) =>
  void decide(store, { action: "install-voice" }, [VOICE_INSTALL]);

export const findTrackers = (store: Store) => void decide(store, { action: "find-trackers" }, [TRACKERS]);

export function readTracker(store: Store, { name, folder }: ConnectorSource): void {
  decide(store, { action: "read-tracker", from: { name, ...(folder && { folder }) } }, [TRACKERS]);
}

async function askToStart(store: Store, says: { refused: string; notHere: string }): Promise<void> {
  store.notice.value = "";
  store.isStarting.value = true;
  const result = await store.host.startSession();
  store.isStarting.value = false;
  if (result === "refused") store.notice.value = says.refused;
  if (result === "not-here") store.notice.value = says.notHere;
}

export const start = (store: Store) => askToStart(store, WORDS.off);

/** Starting on a page outside the running session adds its site. */
export const addSite = (store: Store) => askToStart(store, WORDS.outside);

/** The page a typed remark belongs to. From a tab outside the session it is the last one inside, never the one in front. */
function pageOfTyped(store: Store): PageInfo | undefined {
  if (store.page.value && !store.isOutside.value) return store.page.value;
  const { state } = store.model.value;
  const last = store.lastPage.value;
  return last && state && covers(state, last) ? last : undefined;
}

/** Sends the typed remark as a begin, its marks and an end. */
export function sendTyped(store: Store): void {
  const text = store.typed.value.trim();
  const page = pageOfTyped(store);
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
    store.correctingId.value = undefined;
    store.caret.at = 0;
  });
  store.host.clearMarks();
}

export function removeMark(store: Store, number: number): void {
  store.typed.value = store.typed.value.replaceAll(new RegExp(`\\[${number}\\] ?`, "g"), "");
  store.host.removeMark(number);
}
