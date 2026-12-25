/** The first issue to a destination shows what will be sent at once, and counts as seen only when that was on screen. */
import type { Draft } from "@exploroo/protocol";
import { useEffect, useRef } from "preact/hooks";
import { markSeen } from "../first-look.js";
import { useStore } from "../parts/context.js";
import { WORDS } from "../words.js";
import { CallView } from "./call-view.js";

const { draft: say } = WORDS;

function SeenPreview({ draft, text }: { draft: Draft; text: string }) {
  const store = useStore();
  // Its end, because a long one never fits on the screen as a whole.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current) return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) markSeen(store, draft);
    });
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [store, draft]);
  return (
    <div>
      <CallView draft={draft} preview={text} />
      <div ref={end} />
    </div>
  );
}

export function FirstPreview({ draft }: { draft: Draft }) {
  if (!draft.firstHere) return null;
  return (
    <section class="group">
      <h3 class="label">{say.sent}</h3>
      <p class="note">{draft.preview ? say.firstHere(draft.destination.label) : say.noPreview}</p>
      {draft.preview && <SeenPreview draft={draft} text={draft.preview} />}
    </section>
  );
}
