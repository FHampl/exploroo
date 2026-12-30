/** Issues that reached their destination, newest first, each with its link or file. */
import type { Draft } from "@exploroo/protocol";
import { Drawing } from "../../design/icons.js";
import { openFile } from "../actions.js";
import { useStore } from "../parts/context.js";
import { OutsideLink } from "../parts/outside-link.js";
import { isLocal, visible } from "../safe.js";
import { readSent } from "../sent-actions.js";
import { WORDS } from "../words.js";
import { Handed } from "./handed.js";
import { SentChange } from "./sent-change.js";
import { isEditingSent, SentEditor, SentIssue } from "./sent-issue.js";

const SHOWN = 3;
const { logged } = WORDS;

function Way({ draft, link }: { draft: Draft; link: string }) {
  const store = useStore();
  if (!isLocal(link)) return <OutsideLink address={link} title={draft.text.title} />;
  const path = visible(link);
  return (
    <>
      <button
        type="button"
        class="link"
        aria-label={logged.opensFile(draft.text.title, path)}
        onClick={() => openFile(store, draft.id)}
      >
        {logged.openFile}
      </button>{" "}
      <span class="fact">{path}</span>
    </>
  );
}

function LoggedIssue({ draft }: { draft: Draft }) {
  const store = useStore();
  const { id, change, text } = draft;
  const isOpen = store.openedId.value === id;
  const isEditing = isEditingSent(store, draft);
  return (
    <li class="logged">
      <Drawing of="tick" />
      <div>
        <p class="logged-title">{draft.text.title}</p>
        <p class="logged-where">
          {draft.destination.label}
          {draft.link && (
            <>
              {" · "}
              <Way draft={draft} link={draft.link} />
            </>
          )}
        </p>
        <Handed draft={draft} />
        {change && !isEditing && <SentChange draft={draft} change={change} />}
        <button
          type="button"
          class="link folds"
          aria-expanded={isOpen}
          aria-label={WORDS.change.reads(text.title)}
          onClick={() => readSent(store, id)}
        >
          {WORDS.change.read}
        </button>
      </div>
      {isOpen && (isEditing ? <SentEditor draft={draft} /> : <SentIssue draft={draft} />)}
    </li>
  );
}

export function Logged({ drafts }: { drafts: Draft[] }) {
  const opened = useStore().openedId.value;
  if (drafts.length === 0) return null;
  const newest = drafts.toReversed();
  // The open one stays where it is while others are logged, or what is being typed into it would be lost.
  const isInView = ({ id }: Draft, place: number) => place < SHOWN || id === opened;
  const older = newest.filter((draft, place) => !isInView(draft, place));
  return (
    <section class="group">
      <h2 class="label">{logged.title}</h2>
      <ul class="rows">
        {newest.filter(isInView).map((draft) => (
          <LoggedIssue key={draft.id} draft={draft} />
        ))}
      </ul>
      {older.length > 0 && (
        <details>
          <summary>{logged.more(older.length)}</summary>
          <ul class="rows">
            {older.map((draft) => (
              <LoggedIssue key={draft.id} draft={draft} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
