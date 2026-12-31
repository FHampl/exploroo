/** Works out exactly what would leave for one draft: the fields of the call, or the text of the file. */
import type { DestinationSettings, Draft } from "@exploroo/protocol";
import { visibleOnly, visibleOnlyIn } from "../context/text.js";
import type { Result } from "../ports.js";
import { checkFields } from "./check-fields.js";
import { type FillOptions, fillFields } from "./fill-fields.js";
import { picturesNote } from "./picture-call.js";
import { pluginMaterial } from "./plugin-material.js";
import { renderMarkdown, templateProblem } from "./render.js";

export interface Prepared {
  /** What the person sees before approving. Put it on the draft, so the approval is bound to it. */
  preview: string;
  /** For a connector, the fields of its tool. For a plug-in, the one object it is handed, pictures without their bytes. */
  fields?: Record<string, unknown>;
}

const MAX_PREVIEW = 20_000;

/**
 * A payload too long to show whole is still bound to the approval: the note carries the fingerprint of all of it,
 * the note is part of the preview, and the preview is part of what is approved. Without a fingerprint it is refused.
 */
export function shownWhole(
  text: string,
  fingerprint: FillOptions["fingerprint"],
  after = "",
): Result<string> {
  const most = MAX_PREVIEW - after.length;
  if (text.length <= most) return { ok: true, value: text + after };
  const rest = text.length - most;
  if (!fingerprint) {
    const problem = `It is ${rest} characters too long to be shown whole, so it cannot be approved. Shorten it.`;
    return { ok: false, problem };
  }
  const mark = fingerprint(text).slice(0, 64);
  const note = `\n[The preview ends here. About ${rest} more characters are sent as well. Your approval covers all of it, as ${mark}.]`;
  return { ok: true, value: text.slice(0, most - note.length) + note + after };
}

/** Everything that leaves, as text: what the person approves is this and nothing else. */
function payload(
  draft: Draft,
  destination: DestinationSettings,
  options: FillOptions,
): Result<Prepared & { whole: string; after?: string }> {
  if (destination.kind === "plugin") {
    const handed = pluginMaterial(draft, destination, options.plugin);
    if (!handed.ok) return handed;
    const fields = visibleOnlyIn({ ...handed.value });
    return {
      ok: true,
      value: { preview: "", fields, whole: `${destination.tool}\n${JSON.stringify(fields, null, 2)}` },
    };
  }
  if (destination.kind !== "connector") {
    const problem = templateProblem(options.template ?? "");
    if (problem) return { ok: false, problem: `The issue template cannot be used. ${problem}` };
    const whole = visibleOnly(renderMarkdown(draft, options.template, options.words));
    return { ok: true, value: { preview: "", whole } };
  }
  const filled = fillFields(draft, destination, options);
  const fields = filled.ok ? checkFields(visibleOnlyIn(filled.value), options.inputSchema) : filled;
  if (!fields.ok) return fields;
  const { pictures } = destination;
  const follows = pictures && draft.pictures.length > 0 ? picturesNote(pictures, draft.pictures.length) : "";
  const whole = `${destination.tool}\n${JSON.stringify(fields.value, null, 2)}`;
  return { ok: true, value: { preview: "", fields: fields.value, whole, after: follows } };
}

/**
 * Refuses a draft that the destination would refuse, before anything is sent (ISS-1.b). Text that draws nothing
 * is taken out here once more, at the last step, so what is shown, approved and sent is one text.
 */
export function prepareDelivery(
  draft: Draft,
  destination: DestinationSettings,
  options: FillOptions = {},
): Result<Prepared> {
  const made = payload(draft, destination, options);
  if (!made.ok) return made;
  const { whole, fields, after } = made.value;
  const preview = shownWhole(whole, options.fingerprint, after);
  if (!preview.ok) return preview;
  return { ok: true, value: { preview: preview.value, ...(fields ? { fields } : {}) } };
}
