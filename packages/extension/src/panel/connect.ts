/** Where the panel gets its link and host in the extension. The worker's ports take this place; until then it waits. */
import type { HubLink, PanelHost } from "./link.js";

const nothing = () => {};
const never = () => nothing;

/** Shows "connecting" and does nothing else, so an unfinished build never looks like a working one. */
export function connect(): { link: HubLink; host: PanelHost } {
  return {
    link: {
      send: nothing,
      onMessage: never,
      onStatus: (listener) => {
        listener("connecting");
        return nothing;
      },
    },
    host: {
      startSession: async () => "not-here",
      stopSession: nothing,
      setPointing: nothing,
      startTalking: async () => "microphone-refused",
      stopTalking: nothing,
      removeMark: nothing,
      clearMarks: nothing,
      openLink: nothing,
      openShortcuts: nothing,
      reconnect: nothing,
      onPage: never,
      onPointing: never,
      onCapture: never,
    },
  };
}
