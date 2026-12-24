/** The layer's style sheet: the design tokens, the drawn parts they share with the panel, and the layer's own rules. */
import parts from "../../design/marks.css" with { type: "text" };
import tokens from "../../design/tokens.css" with { type: "text" };
import host from "./host.css" with { type: "text" };
import layer from "./layer.css" with { type: "text" };

/** The tokens sit on the stage and not on the host, where the page could set its own values for them. */
export function layerSheet(): CSSStyleSheet {
  // A constructed sheet is not subject to the page's content security policy.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync([host, tokens.replaceAll(":root", "#stage"), parts, layer].join("\n"));
  return sheet;
}
