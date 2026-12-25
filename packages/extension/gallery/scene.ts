/** How a state of the gallery is put together: a connected panel, and what happens to it one after the other. */
import type { FromHub } from "@exploroo/protocol";
import type { FakePanel } from "../src/panel/link.fake.js";
import type { Store } from "../src/panel/store.js";
import { PAGE } from "./fixtures.js";

export type Scene = (panel: FakePanel, store: Store) => void;

/** A connected panel on the order desk, told these messages. */
export const on =
  (...messages: FromHub[]): Scene =>
  (panel) => {
    panel.page(PAGE);
    panel.status("connected");
    panel.say(...messages);
  };

export const andThen =
  (first: Scene, next: Scene): Scene =>
  (panel, store) => {
    first(panel, store);
    next(panel, store);
  };
