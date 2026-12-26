/** The pictures of a draft, small. A press shows one whole, with a way to open it full size and to keep it. */
import type { Draft, PictureInfo } from "@exploroo/protocol";
import { useRef } from "preact/hooks";
import { useStore } from "../parts/context.js";
import type { Viewed } from "../picture.js";
import { lookAtPicture } from "../picture-actions.js";
import { WORDS } from "../words.js";

const { draft: say } = WORDS;

/** Letters, numbers and spaces of the title, so that the downloaded file says what it shows. */
function fileName(title: string, at: number, format: PictureInfo["format"]): string {
  const plain = title
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .slice(0, 60);
  return `${plain.trim() || "picture"} ${at}.${format === "image/png" ? "png" : "jpg"}`;
}

interface Open {
  viewed: Viewed;
  name: string;
  file: string;
  onClose(): void;
}

function Shown({ viewed, name, file, onClose }: Open) {
  const isUnanswered = useStore().unanswered.value.has(viewed.pictureId);
  if (!viewed.url) {
    if (viewed.missing) return <p class="outcome">{viewed.missing}</p>;
    return <p class="note">{isUnanswered ? say.noPicture : say.fetching}</p>;
  }
  return (
    <figure class="shown-picture">
      <img src={viewed.url} alt={name} />
      <figcaption>
        <a class="link" href={viewed.url} target="_blank" rel="noopener">
          {say.fullSize}
        </a>
        <a class="link" href={viewed.url} download={file}>
          {say.download}
        </a>
        <button type="button" class="link" aria-label={say.closes(name)} onClick={onClose}>
          {say.close}
        </button>
      </figcaption>
    </figure>
  );
}

export function Pictures({ draft }: { draft: Draft }) {
  const store = useStore();
  const small = useRef<HTMLDivElement>(null);
  const { id, pictures, text } = draft;
  const viewed = store.viewed.value?.draftId === id ? store.viewed.value : undefined;
  const at = pictures.findIndex((picture) => picture.id === viewed?.pictureId);
  const open = pictures[at];
  if (pictures.length === 0) return null;
  return (
    <>
      <div class="pictures" ref={small}>
        {pictures.map((picture, place) => (
          <button
            key={picture.id}
            type="button"
            class="picture"
            aria-label={say.picture(place + 1, pictures.length)}
            aria-expanded={picture.id === open?.id}
            onClick={() => lookAtPicture(store, id, picture.id)}
          >
            {picture.thumbnail ? <img src={picture.thumbnail} alt="" /> : <span class="picture-blank" />}
          </button>
        ))}
      </div>
      {viewed && open && (
        <Shown
          viewed={viewed}
          name={say.picture(at + 1, pictures.length)}
          file={fileName(text.title, at + 1, open.format)}
          onClose={() => {
            // The button goes with the picture, so the focus returns to where it was opened.
            small.current?.querySelectorAll("button")[at]?.focus();
            lookAtPicture(store, id, open.id);
          }}
        />
      )}
    </>
  );
}
