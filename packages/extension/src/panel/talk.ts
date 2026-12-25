/** The talk button: one press turns listening on, the next turns it off (TLK-7.a). */
import { canCapture, isListening, openQuestion, type Store } from "./store.js";
import { WORDS } from "./words.js";

/** A spoken remark answers the open question. It never corrects a draft by itself: the AI hears which one is meant. */
async function open(store: Store): Promise<void> {
  store.notice.value = "";
  const question = openQuestion(store);
  const result = await store.host.startTalking(question && { kind: "ask", id: question.id });
  if (result !== "microphone-refused") return;
  store.isLatched.value = false;
  store.notice.value = WORDS.input.microphone;
}

function close(store: Store, how: "send" | "throw-away"): void {
  store.isLatched.value = false;
  store.host.stopTalking(how);
}

const isOpen = (store: Store) => isListening(store) || store.isLatched.value;

export function toggleTalk(store: Store): void {
  if (isOpen(store)) {
    close(store, "send");
    return;
  }
  if (!canCapture(store)) return;
  void open(store);
  store.isLatched.value = true;
  store.host.keepListening();
}

export function throwAwayTalk(store: Store): void {
  if (isOpen(store)) close(store, "throw-away");
}
