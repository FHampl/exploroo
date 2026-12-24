/** Where the person is: the page's address without anything secret, its title and the window. */
import type { Place, View } from "@exploroo/protocol";
import { viewNow } from "../dom/boxes.js";
import { bareAddress, safeText } from "../redact/scrub.js";

/** The document's own origin. `location.origin` says "null" in a frame without an address of its own. */
export const originNow = () => globalThis.origin;

export function placeNow(): Place {
  return {
    origin: originNow().slice(0, 300),
    address: bareAddress(location.href),
    title: safeText(document.title, 300),
  };
}

/** What an app calls another page. A changed query or a jump within the page is not one, a `#/route` is. */
export function routeOf({ pathname, hash }: Pick<Location, "pathname" | "hash">): string {
  return /^#[/!]/.test(hash) ? pathname + hash.replace(/\?.*$/, "") : pathname;
}

/** Title and address settle a moment after the app has changed its route. */
const SETTLE_MS = 60;

export class Whereabouts {
  readonly #onRoute: () => void;
  readonly #onMoved: (place: Place, view: View) => void;
  #route = routeOf(location);
  #told = "";
  #timer = 0;

  constructor(onRoute: () => void, onMoved: (place: Place, view: View) => void) {
    this.#onRoute = onRoute;
    this.#onMoved = onMoved;
    this.#told = JSON.stringify([placeNow(), viewNow()]);
  }

  start(): void {
    navigation.addEventListener("currententrychange", this.look);
    addEventListener("resize", this.look);
  }

  stop(): void {
    navigation.removeEventListener("currententrychange", this.look);
    removeEventListener("resize", this.look);
    clearTimeout(this.#timer);
  }

  readonly look = (): void => {
    const route = routeOf(location);
    if (route !== this.#route) {
      this.#route = route;
      this.#onRoute();
    }
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(this.#tell, SETTLE_MS);
  };

  readonly #tell = (): void => {
    const [place, view] = [placeNow(), viewNow()];
    const now = JSON.stringify([place, view]);
    if (now === this.#told) return;
    this.#told = now;
    this.#onMoved(place, view);
  };
}
