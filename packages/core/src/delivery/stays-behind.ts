/** Says in words what a destination will not receive, so nobody is surprised after approving. */
import type { DestinationSettings, Draft } from "@exploroo/protocol";
import { textsOf } from "./mapping.js";
import { notHanded, type WithPlugin } from "./plugin-material.js";
import { DEFAULT_TEMPLATE, type Layout, templateProblem } from "./render.js";
import { MAX_ERRORS, type Placeholder, placeholdersIn, plainValues } from "./values.js";

const PARTS: Readonly<Partial<Record<Placeholder, string>>> = {
  title: "The title",
  kind: "The kind",
  happened: "What happened",
  expected: "What you expected",
  steps: "The steps",
  address: "The address of the page",
  page: "The title of the page",
  element: "The element you marked",
  errors: "The errors on the page",
  words: "Your own words",
  priority: "The priority",
  labels: "The labels",
};

function usedBy(destination: DestinationSettings, layout: Layout): Set<string> {
  const template =
    layout.template?.trim() && !templateProblem(layout.template) ? layout.template : DEFAULT_TEMPLATE;
  if (destination.kind !== "connector") {
    return new Set(["title", "kind", "priority", "labels", ...placeholdersIn(template)]);
  }
  const used = Object.values(destination.fields).flatMap(textsOf).flatMap(placeholdersIn);
  return new Set(used.includes("body") ? [...used, ...placeholdersIn(template)] : used);
}

export function staysBehind(
  draft: Draft,
  destination: DestinationSettings,
  layout: Layout & WithPlugin = {},
): string[] {
  if (destination.kind === "plugin") return notHanded(draft, layout.plugin?.receives ?? []);
  const used = usedBy(destination, layout);
  const values = plainValues(draft);
  const lines = Object.entries(PARTS)
    .filter(([name]) => values[name as Placeholder] !== "" && !used.has(name))
    .map(([, words]) => `${words}: no field of this destination takes it.`);
  const pictures = draft.pictures.length;
  if (destination.kind === "connector" && !destination.pictures && pictures > 0) {
    const [what, them] = pictures === 1 ? ["The picture", "it"] : [`${pictures} pictures`, "them"];
    lines.unshift(
      `${what}: not part of what is sent. Once the issue is logged, a button opens the folder with ${them}, and another one uploads ${them} if this destination can take pictures.`,
    );
  }
  const errors = draft.trouble.length;
  if (used.has("errors") && errors > MAX_ERRORS) {
    lines.push(`${errors - MAX_ERRORS} of ${errors} errors: only the latest ${MAX_ERRORS} are written out.`);
  }
  return lines;
}
