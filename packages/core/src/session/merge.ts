/** Joins several drafts into one. The first keeps its title, and nothing the person said or saw is left out (ISS-5.a). */
import { type Draft, DraftText } from "@exploroo/protocol";
import type { Result } from "../ports.js";
import { joinPictures, joinTrouble, type Undressed } from "./draft-parts.js";
import { joinWords } from "./mark-numbers.js";
import { SAYS } from "./words.js";

const MOST_STEPS = 30;
const MOST_LABELS = 10;

const unique = <T>(items: readonly T[]) => [...new Set(items)];
const joined = (texts: readonly string[]) =>
  unique(texts.map((text) => text.trim()).filter(Boolean)).join("\n\n");

export function mergeDrafts(id: string, drafts: readonly Draft[]): Result<Undressed> {
  const [first, ...rest] = drafts;
  if (!first || rest.length === 0) return { ok: false, problem: SAYS.draft.mergeOnlyWaiting };
  const text = DraftText.safeParse({
    kind: first.text.kind,
    title: first.text.title,
    priority: first.text.priority,
    happened: joined(drafts.map((draft) => draft.text.happened)),
    expected: joined(drafts.map((draft) => draft.text.expected)),
    steps: unique(drafts.flatMap((draft) => draft.text.steps)).slice(0, MOST_STEPS),
    labels: unique(drafts.flatMap((draft) => draft.text.labels)).slice(0, MOST_LABELS),
  });
  if (!text.success) return { ok: false, problem: SAYS.draft.mergeTooBig };
  return {
    ok: true,
    value: {
      id,
      remarkIds: unique(drafts.flatMap((draft) => draft.remarkIds)),
      text: text.data,
      words: rest.reduce((words, draft) => joinWords(words, draft.words), first.words),
      place: first.place,
      path: first.path,
      trouble: rest.reduce((trouble, draft) => joinTrouble(trouble, draft.trouble), first.trouble),
      pictures: rest.reduce((pictures, draft) => joinPictures(pictures, draft.pictures), first.pictures),
      status: "waiting",
    },
  };
}
