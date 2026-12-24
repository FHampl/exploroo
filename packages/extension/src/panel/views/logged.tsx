/** Issues that reached their destination, newest first, each with its link or file. */
import type { Draft } from "@exploroo/protocol";
import { Drawing } from "../../design/icons.js";
import { OutsideLink } from "../parts/outside-link.js";
import { WORDS } from "../words.js";

const SHOWN = 3;
const { logged } = WORDS;

function LoggedIssue({ draft }: { draft: Draft }) {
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
              <OutsideLink address={draft.link} title={draft.text.title} />
            </>
          )}
        </p>
        <p class="note">{logged.handedOver}</p>
      </div>
    </li>
  );
}

export function Logged({ drafts }: { drafts: Draft[] }) {
  if (drafts.length === 0) return null;
  const newest = drafts.toReversed();
  const older = newest.slice(SHOWN);
  return (
    <section class="group">
      <h2 class="label">{logged.title}</h2>
      <ul class="rows">
        {newest.slice(0, SHOWN).map((draft) => (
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
