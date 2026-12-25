/** Finds a remark the hub holds already, so one that a surface sends again after a crash is not taken twice. */
import type { DeliveryDesk } from "../delivery/desk.js";
import type { Threads } from "./threads.js";

export interface KnownRemark {
  /** The remark its words are part of. */
  remarkId: string;
  text: string;
  typed: boolean;
}

/** `surfaceId` is the id the surface gave the words: of a remark, or of an answer that joined one. */
export function knownRemark(
  threads: Threads,
  desk: DeliveryDesk,
  surfaceId: string,
): KnownRemark | undefined {
  for (const thread of threads.open) {
    const said = thread.said.find((one) => one.surfaceId === surfaceId);
    if (said) return { remarkId: thread.id, text: said.remark.words.text, typed: !said.remark.words.spoken };
  }
  const draft = desk.drafts.find(({ remarkIds }) => remarkIds.includes(surfaceId));
  if (!draft) return undefined;
  const words = draft.words[draft.remarkIds.indexOf(surfaceId)];
  return { remarkId: surfaceId, text: words?.text ?? "", typed: words?.spoken === false };
}
