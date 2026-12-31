/** What became of the pictures of a logged issue: beside its file, in its tracker, or here for the person to bring there. */
import type { Draft } from "@exploroo/protocol";
import { useRef } from "preact/hooks";
import { showPictures } from "../actions.js";
import { useStore } from "../parts/context.js";
import { useStayed } from "../parts/stayed.js";
import { Wait } from "../parts/wait.js";
import { isLocal } from "../safe.js";
import { askAbout, sendPictures } from "../sent-actions.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";
import { AskedNote } from "./asked-note.js";
import { Pictures } from "./pictures.js";

const { logged, upload: say } = WORDS;

function Folder({ draft: { id, pictures, text } }: { draft: Draft }) {
  const store = useStore();
  return (
    <button
      type="button"
      class="link"
      aria-label={logged.showsPictures(pictures.length, text.title)}
      onClick={() => showPictures(store, id)}
    >
      {logged.showPictures(pictures.length)}
    </button>
  );
}

function Press({ draft }: { draft: Draft }) {
  const store = useStore();
  const { pictures, text, upload } = draft;
  const isAgain = upload?.status === "failed";
  return (
    <button
      type="button"
      class="side"
      aria-label={isAgain ? say.againFor(text.title) : say.presses(pictures.length, text.title)}
      disabled={!canAct(store) || store.busy.value.has(draft.id)}
      onClick={() => sendPictures(store, draft)}
    >
      {isAgain ? say.again : say.press(pictures.length)}
    </button>
  );
}

/** Not sent yet, or not all of them. */
function Open({ draft }: { draft: Draft }) {
  const store = useStore();
  const { id, pictures, upload, destination } = draft;
  const amount = pictures.length;
  const isPressed = store.uploadingId.value === id;
  const isLooking = isPressed && store.busy.value.has(id);
  const part = useRef<HTMLDivElement>(null);
  const stayed = useStayed(part, isPressed);
  return (
    <div class="handed" ref={part}>
      {upload?.status === "failed" ? (
        <p class="outcome" role="alert">
          <strong>{say.failed(amount, destination.label)}</strong> {upload.problem}
        </p>
      ) : (
        <p class="note">{logged.picturesStay(amount, destination.label)}</p>
      )}
      {upload?.status === "asked" ? (
        <AskedNote
          ask={askAbout(store, draft, "pictures")}
          text={say.answerFirst}
          mayCome={() => isPressed && stayed.current === true}
        />
      ) : (
        <div class="buttons">
          <Press draft={draft} />
        </div>
      )}
      <Wait text={isLooking ? say.looking(destination.label) : undefined} />
      <Folder draft={draft} />
    </div>
  );
}

function Upload({ draft }: { draft: Draft }) {
  const { pictures, upload, destination } = draft;
  switch (upload?.status) {
    case "sending":
      return (
        <p class="note" role="status">
          {say.sending(pictures.length, destination.label)}
        </p>
      );
    case "done":
      return (
        <p class="note" role="status">
          {say.done(pictures.length, destination.label)}
        </p>
      );
    case "cannot":
      return (
        <>
          <p class="note" role="status">
            {upload.problem} {logged.picturesYours(pictures.length)}
          </p>
          <Folder draft={draft} />
        </>
      );
    default:
      return <Open draft={draft} />;
  }
}

/** The pictures can be looked at here while Exploroo still has the files. */
export function Handed({ draft }: { draft: Draft }) {
  const { pictures, picturesIn, link } = draft;
  if (picturesIn) {
    return (
      <div class="handed">
        <Pictures draft={draft} />
        <Upload draft={draft} />
      </div>
    );
  }
  if (!link || !isLocal(link) || pictures.length === 0) return <p class="note">{logged.handedOver}</p>;
  return (
    <>
      <Pictures draft={draft} />
      <p class="note">{logged.beside(pictures.length)}</p>
    </>
  );
}
