/** What travels with a draft: small pictures and counts on the card, everything else one press away. */
import type { Draft, Trouble } from "@exploroo/protocol";
import { MarkTag } from "../../design/kind.js";
import { Fact, Facts } from "../parts/facts.js";
import { WORDS } from "../words.js";
import { CallView } from "./call-view.js";
import { Pictures } from "./pictures.js";

const { draft: say } = WORDS;
const KINDS: Trouble["kind"][] = ["request", "uncaught", "console"];

export function countsOf({ pictures, trouble }: Draft): string {
  const counts = KINDS.map((kind) => ({ kind, amount: trouble.filter((one) => one.kind === kind).length }));
  const found = counts
    .filter(({ amount }) => amount > 0)
    .map(({ kind, amount }) => say.trouble(kind, amount));
  if (pictures.length > 0) found.unshift(say.pictures(pictures.length));
  return found.join(" · ") || say.none;
}

export function Evidence({ draft }: { draft: Draft }) {
  return (
    <div class="evidence">
      <Pictures draft={draft} />
      <p class="fact">{countsOf(draft)}</p>
    </div>
  );
}

function TroubleLine({ trouble }: { trouble: Trouble }) {
  const request = [trouble.method, trouble.address, trouble.status].filter(Boolean).join(" ");
  return (
    <li class="fact">
      {request && `${request}: `}
      {trouble.message}
    </li>
  );
}

function summaryOf(preview: string | undefined, isSent: boolean): string {
  if (!preview) return say.everything;
  return isSent ? say.everythingSent : say.everythingAndText;
}

/** The app's own facts and the exact text, for whoever wants to check before approving, or afterwards. */
export function Attached({ draft }: { draft: Draft }) {
  // The first issue to a destination shows its text on the card itself.
  const isSent = draft.status === "logged";
  const preview = draft.firstHere && !isSent ? undefined : draft.preview;
  const marks = draft.words.flatMap((words) => words.marks);
  return (
    <div class="attached">
      <details>
        <summary>{summaryOf(preview, isSent)}</summary>
        <Facts>
          <Fact term={say.page}>
            {draft.place.title} <span class="fact">{draft.place.address}</span>
          </Fact>
          {marks.length > 0 && (
            <Fact term={say.elements}>
              {marks.map(({ number, target }, place) => (
                <p key={place}>
                  <MarkTag number={number} kind={draft.text.kind} /> {target.name}{" "}
                  <span class="fact">{target.role}</span>
                </p>
              ))}
            </Fact>
          )}
          {draft.trouble.length > 0 && (
            <Fact term={say.errors}>
              <ul class="plain">
                {draft.trouble.map((trouble, place) => (
                  <TroubleLine key={place} trouble={trouble} />
                ))}
              </ul>
            </Fact>
          )}
        </Facts>
        {preview && (
          <>
            <span class="label">{isSent ? say.wasSent : say.sent}</span>
            <CallView draft={draft} preview={preview} label={isSent ? say.wasPreview : say.preview} />
          </>
        )}
      </details>
    </div>
  );
}
