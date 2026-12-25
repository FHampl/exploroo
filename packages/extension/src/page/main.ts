/** Entry of the in-page layer. Asks the worker whether a session is on here, and sleeps while none is. */
import type { PageState } from "../wire/to-page.js";
import { viewNow } from "./dom/boxes.js";
import { Gate } from "./gate.js";
import { Link } from "./link.js";
import { originNow, placeNow } from "./path/where.js";
import { Session } from "./session.js";

/** Not there from the first moment, so the page could have listened first. Blank frames are always complete. */
const isLate = document.readyState !== "loading" && location.protocol.startsWith("http");

const gate = new Gate();
const link = new Link(() => converge({ on: false }));
let session: Session | undefined;

function converge(state: PageState): void {
  if (state.on && state.sites.includes(originNow())) {
    if (session) session.update(state);
    else session = new Session(link, gate, state, isLate);
    return;
  }
  session?.stop();
  session = undefined;
}

async function announce(): Promise<void> {
  const message = { place: placeNow(), view: viewNow(), top: window === top, late: isLate };
  converge(await link.here({ type: "here", ...message }));
}

gate.arm();
link.listen((message) => {
  if (message.type === "flush") return session?.flush() ?? true;
  if (message.type !== "state") return session?.answer(message);
  converge(message.state);
  return undefined;
});
// Back from the back-forward cache, the session may have ended or begun in the meantime.
addEventListener("pageshow", (event) => event.persisted && void announce());
void announce();
