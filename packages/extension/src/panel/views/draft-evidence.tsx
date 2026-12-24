/** What travels with a draft: small pictures and counts on the card, everything else one press away. */
import type { Draft, Trouble } from "@exploroo/protocol";
import { MarkTag } from "../../design/kind.js";
import { CodeBox } from "../parts/code-box.js";
import { Fact, Facts } from "../parts/facts.js";
import { WORDS } from "../words.js";

const { draft: say } = WORDS;
const KINDS: Trouble["kind"][] = ["request", "uncaught", "console"];

function countsOf({ pictures, trouble }: Draft): string {
  const counts = KINDS.map((kind) => ({ kind, amount: trouble.filter((one) => one.kind === kind).length }));
  const found = counts
    .filter(({ amount }) => amount > 0)
    .map(({ kind, amount }) => say.trouble(kind, amount));
  if (pictures.length > 0) found.unshift(say.pictures(pictures.length));
  return found.join(" · ") || say.none;
}

export function Evidence({ draft }: { draft: Draft }) {
  const { pictures } = draft;
  return (
    <div class="evidence">
      {pictures.length > 0 && (
        <div class="pictures">
          {pictures.map((picture, place) =>
            picture.thumbnail ? (
              <img key={picture.id} src={picture.thumbnail} alt={say.picture(place + 1, pictures.length)} />
            ) : (
              <span key={picture.id} class="picture-blank" />
            ),
          )}
        </div>
      )}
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

/** The app's own facts and the exact text, for whoever wants to check before approving. */
export function Attached({ draft }: { draft: Draft }) {
  // The first issue to a destination shows its text on the card itself.
  const preview = draft.firstHere ? undefined : draft.preview;
  const marks = draft.words.flatMap((words) => words.marks);
  return (
    <div class="attached">
      <details>
        <summary>{preview ? say.everythingAndText : say.everything}</summary>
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
            <span class="label">{say.preview}</span>
            <CodeBox label={say.preview} text={preview} />
          </>
        )}
      </details>
    </div>
  );
}
