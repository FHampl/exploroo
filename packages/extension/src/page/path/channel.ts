/** The names of the events between the page's own world and the layer. Strings only: objects do not cross worlds. */

/** From the page's world: one problem as JSON, or an empty text for "I am here". */
export const CHANNEL = "exploroo-trouble";
/** To the page's world: the layer listens now. */
export const READY = "exploroo-ready";
/** To the page's world: put the console back and forget everything. */
export const STOP = "exploroo-stop";
