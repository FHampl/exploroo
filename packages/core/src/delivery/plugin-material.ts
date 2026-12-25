/** What a plug-in is handed for one draft: only what it was granted, and exactly what the preview shows. */
import type { DestinationSettings, Draft, PictureInfo, PluginSettings } from "@exploroo/protocol";
import type { PluginMaterial, PluginPicture, Result } from "../ports.js";
import { picturePath } from "./values.js";

export type PluginDestination = Extract<DestinationSettings, { kind: "plugin" }>;
type Grant = PluginSettings["receives"][number];

/** The installed plug-in that a plug-in destination names. Without it nothing is prepared. */
export interface WithPlugin {
  plugin?: PluginSettings | undefined;
}

/** A picture without its bytes, under the name its file would have. */
export function pictureNote(info: PictureInfo): PluginPicture {
  const name = picturePath(info).split("/").at(-1) ?? "picture";
  return { name, type: info.format, width: info.width, height: info.height };
}

/** CUS-3.b: a part the plug-in was not granted is not in what it gets, not even empty. */
export function draftMaterial(draft: Draft, receives: readonly Grant[]): PluginMaterial {
  const { id, remarkIds, text, words, place, link } = draft;
  const whole = { id, remarkIds, text, words, place, ...(link === undefined ? {} : { link }) };
  return {
    ...(receives.includes("draft") ? { draft: whole } : {}),
    ...(receives.includes("journey") ? { journey: draft.path } : {}),
    ...(receives.includes("trouble") ? { trouble: draft.trouble } : {}),
    ...(receives.includes("pictures") ? { pictures: draft.pictures.map(pictureNote) } : {}),
  };
}

/** Refuses before anything is sent when the plug-in is gone or no longer has the tool. */
export function pluginMaterial(
  draft: Draft,
  destination: PluginDestination,
  plugin: PluginSettings | undefined,
): Result<PluginMaterial> {
  const fix = "Install it again, or choose another destination.";
  if (!plugin) return { ok: false, problem: `The plug-in ${destination.plugin} is not installed.`, fix };
  if (!plugin.tools.includes(destination.tool)) {
    const problem = `The plug-in ${plugin.label} was not granted the tool ${destination.tool}.`;
    return { ok: false, problem, fix };
  }
  return { ok: true, value: draftMaterial(draft, plugin.receives) };
}

const amount = (count: number, one: string, many: string) => (count === 1 ? one : `${count} ${many}`);

/** Says in words what the plug-in does not get, so nobody is surprised after approving. */
export function notHanded(draft: Draft, receives: readonly Grant[]): string[] {
  const why = "this plug-in was not granted";
  const pictures = draft.pictures.length;
  const lines = [
    receives.includes("draft") ? "" : `The text of the issue, your words and the page: ${why} them.`,
    receives.includes("journey") || draft.path.length === 0 ? "" : `The steps you took: ${why} them.`,
    receives.includes("trouble") || draft.trouble.length === 0 ? "" : `The errors on the page: ${why} them.`,
    receives.includes("pictures") || pictures === 0
      ? ""
      : `${amount(pictures, "The picture", "pictures")}: ${why} ${pictures === 1 ? "it" : "them"}.`,
  ];
  return lines.filter(Boolean);
}
