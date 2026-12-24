/** The panel's entry in the extension: finds its place in the page and starts. */
import { connect } from "./connect.js";
import { mountPanel } from "./mount.js";

const root = document.getElementById("panel");
if (root) {
  const { link, host } = connect();
  mountPanel(root, link, host);
}
