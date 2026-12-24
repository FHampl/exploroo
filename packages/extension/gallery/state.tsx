/** Draws the real panel in the state named in the address, over a link and host in memory. */
import { createFakePanel } from "../src/panel/link.fake.js";
import { mountPanel } from "../src/panel/mount.js";
import { STATES } from "./states.js";

const name = location.hash.slice(1) || "draft";
const root = document.getElementById("panel");
const show = STATES[name];

if (root && show) {
  const panel = createFakePanel();
  const store = mountPanel(root, panel.link, panel.host);
  show(panel, store);
  Object.assign(window, { panel, store });
}
