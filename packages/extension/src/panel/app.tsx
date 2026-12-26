/** The whole panel: picks the one view that fits what is happening, and keeps focus and announcements in order. */
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { StoreContext } from "./parts/context.js";
import { Settings } from "./settings/settings.js";
import { isHandsFree, isListening, type Store } from "./store.js";
import { throwAwayTalk } from "./talk.js";
import { Composer } from "./views/composer.js";
import { Conversation } from "./views/conversation.js";
import { DiskLine } from "./views/disk-line.js";
import { Header } from "./views/header.js";
import { Listening } from "./views/listening.js";
import { Off } from "./views/off.js";
import { Connecting, ConnectionLost, HubMissing } from "./views/trouble.js";
import { WORDS } from "./words.js";

function Present({ store }: { store: Store }) {
  const { state } = store.model.value;
  const capture = store.capture.value;
  if (store.status.value === "hub-missing") return <HubMissing />;
  if (!state) return store.status.value === "lost" ? null : <Connecting />;
  // While listening stays on, the drafts stay in view as they arrive.
  if (capture && isListening(store) && !isHandsFree(store)) return <Listening capture={capture} />;
  if (store.screen.value === "settings") return <Settings overview={state.overview} />;
  return state.state === "off" ? <Off overview={state.overview} /> : <Conversation state={state} />;
}

/** When the thing in focus disappears, such as an approved draft, focus goes to the content and not to nowhere. */
function useRescuedFocus(content: RefObject<HTMLElement>): void {
  const hadFocus = useRef(false);
  useEffect(() => {
    if (hadFocus.current && document.activeElement === document.body) content.current?.focus();
    hadFocus.current = document.activeElement !== document.body;
  });
  useEffect(() => {
    const note = () => {
      hadFocus.current = true;
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);
}

function useEscape(store: Store): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") throwAwayTalk(store);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [store]);
}

export function App({ store }: { store: Store }) {
  const content = useRef<HTMLElement>(null);
  const { state } = store.model.value;
  // Read here so this component draws again, and checks the focus, when something in it may have gone.
  void [store.selectedId.value, store.drafts.value, store.editingId.value, store.chosen.value];
  void [store.model.value.drafts, store.changingId.value];
  useRescuedFocus(content);
  useEscape(store);
  const isMissing = store.status.value === "hub-missing";
  const isOff = state?.state === "off";
  const hasBar = state && !isOff && !isMissing && (store.screen.value === "session" || isListening(store));
  return (
    <StoreContext.Provider value={store}>
      <Header />
      <main class="sheet" ref={content} tabIndex={-1} aria-label={WORDS.bar.conversation}>
        {store.status.value === "lost" && <ConnectionLost />}
        <Present store={store} />
      </main>
      {hasBar && <Composer />}
      {state && isOff && !isMissing && (
        <footer class="bar">
          <DiskLine disk={state.overview.disk} isOn={false} />
        </footer>
      )}
      <p class="unseen" role="status">
        {store.news.value}
      </p>
    </StoreContext.Provider>
  );
}
