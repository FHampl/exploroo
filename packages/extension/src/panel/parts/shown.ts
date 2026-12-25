/** Makes hidden characters visible in every text the panel draws, so that no view can forget to. */
import { options, type VNode } from "preact";
import { visible } from "../safe.js";

/** Read aloud or shown on hover, so they must not hide anything either. */
const SPOKEN = ["aria-label", "alt", "title", "placeholder"];

let isOn = false;

export function showHiddenCharacters(): void {
  if (isOn) return;
  isOn = true;
  const before = options.vnode;
  options.vnode = (node: VNode) => {
    // A text has no type, and its props are the text itself.
    const made = node as { type: unknown; props: unknown };
    if (typeof made.props === "string") made.props = visible(made.props);
    else if (typeof made.type === "string") {
      const props = made.props as Record<string, unknown>;
      for (const name of SPOKEN) {
        const text = props[name];
        if (typeof text === "string") props[name] = visible(text);
      }
    }
    before?.(node);
  };
}
