/** Draws the panel into a page, over any link and host. The extension and the gallery both start here. */
import { render } from "preact";
import { App } from "./app.js";
import type { HubLink, PanelHost } from "./link.js";
import { showHiddenCharacters } from "./parts/shown.js";
import { followOrders } from "./spoken.js";
import { createStore, type Store } from "./store.js";

export function mountPanel(root: HTMLElement, link: HubLink, host: PanelHost): Store {
  showHiddenCharacters();
  const store = createStore(link, host);
  followOrders(store);
  render(<App store={store} />, root);
  return store;
}
