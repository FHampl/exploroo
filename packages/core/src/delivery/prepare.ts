/** Works out exactly what would leave for one draft: the fields of the call, or the text of the file. */
import type { DestinationSettings, Draft } from "@exploroo/protocol";
import type { Result } from "../ports.js";
import { checkFields } from "./check-fields.js";
import { type FillOptions, fillFields } from "./fill-fields.js";
import { pluginMaterial } from "./plugin-material.js";
import { renderMarkdown, templateProblem } from "./render.js";

export interface Prepared {
  /** What the person sees before approving. Put it on the draft, so the approval is bound to it. */
  preview: string;
  /** For a connector, the fields of its tool. For a plug-in, the one object it is handed, pictures without their bytes. */
  fields?: Record<string, unknown>;
}

const MAX_PREVIEW = 20_000;

function shown(text: string): string {
  const note = "\n[The preview ends here. The rest is sent as well.]";
  return text.length > MAX_PREVIEW ? text.slice(0, MAX_PREVIEW - note.length) + note : text;
}

/** Refuses a draft that the destination would refuse, before anything is sent (ISS-1.b). */
export function prepareDelivery(
  draft: Draft,
  destination: DestinationSettings,
  options: FillOptions = {},
): Result<Prepared> {
  if (destination.kind === "plugin") {
    const handed = pluginMaterial(draft, destination, options.plugin);
    if (!handed.ok) return handed;
    const preview = shown(`${destination.tool}\n${JSON.stringify(handed.value, null, 2)}`);
    return { ok: true, value: { preview, fields: { ...handed.value } } };
  }
  if (destination.kind !== "connector") {
    const problem = templateProblem(options.template ?? "");
    if (problem) return { ok: false, problem: `The issue template cannot be used. ${problem}` };
    return { ok: true, value: { preview: shown(renderMarkdown(draft, options.template, options.words)) } };
  }
  const filled = fillFields(draft, destination, options);
  const fields = filled.ok ? checkFields(filled.value, options.inputSchema) : filled;
  if (!fields.ok) return fields;
  const preview = shown(`${destination.tool}\n${JSON.stringify(fields.value, null, 2)}`);
  return { ok: true, value: { preview, fields: fields.value } };
}
