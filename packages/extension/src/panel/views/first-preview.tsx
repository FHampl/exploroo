/** The first issue to a destination shows its exact text at once, and counts as seen only when that was on screen. */
import type { Draft } from "@exploroo/protocol";
import { useEffect, useRef } from "preact/hooks";
import { markSeen } from "../first-look.js";
import { CodeBox } from "../parts/code-box.js";
import { useStore } from "../parts/context.js";
import { WORDS } from "../words.js";

const { draft: say } = WORDS;

function SeenPreview({ draft, text }: { draft: Draft; text: string }) {
  const store = useStore();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) markSeen(store, draft);
      },
      { threshold: 0.6 },
    );
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, [store, draft]);
  return (
    <div ref={box}>
      <CodeBox label={say.preview} text={text} />
    </div>
  );
}

export function FirstPreview({ draft }: { draft: Draft }) {
  if (!draft.firstHere) return null;
  return (
    <section class="group">
      <h3 class="label">{say.preview}</h3>
      <p class="note">{draft.preview ? say.firstHere(draft.destination.label) : say.noPreview}</p>
      {draft.preview && <SeenPreview draft={draft} text={draft.preview} />}
    </section>
  );
}
