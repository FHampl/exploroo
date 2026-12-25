/** Starts, follows and ends a session: which tabs and sites belong to it, and what the hub is told about that. */
import type { Place, StateMessage, View } from "@exploroo/protocol";
import type { StartResult } from "../panel/link.js";
import type { PageState } from "../wire/to-page.js";
import type { KeptSession, SessionTab } from "./memory.js";
import { tellTab, wakeTab } from "./pages.js";
import { placeOfTab, viewIn, viewOfTab } from "./place.js";
import type { Requests } from "./requests.js";
import { allowedOf, originOf, registerFor } from "./sites.js";
import type { Talk, TalkParts } from "./talk.js";

export interface SessionParts extends TalkParts {
  talk: Talk;
  requests: Requests;
  /** What a page of the session is told now. */
  pageState(): PageState;
  /** The language replies are said in. */
  language(): string;
}

const same = (a: readonly string[], b: readonly string[]) => a.join() === b.join();

export class Session {
  readonly #parts: SessionParts;

  constructor(parts: SessionParts) {
    this.#parts = parts;
  }

  /**
   * The panel has asked the browser for the permission already, inside the person's click. While a session is on, the
   * tab and its site join it, and its remarks and drafts stay.
   */
  async start(tabId: number, origin: string): Promise<StartResult> {
    const { memory, hub, requests, microphone, voice } = this.#parts;
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab || originOf(tab.url) !== origin) return "not-here";
    const sites = await allowedOf([origin, ...memory.now.sites, ...memory.now.settingsSites]);
    if (!sites.includes(origin)) return "refused";
    const place = placeOfTab(tab, memory.now.mask);
    if (!place) return "not-here";
    const view = (await viewIn(tabId)) ?? viewOfTab(tab);
    const isNew = memory.now.session === undefined;
    this.#join({ id: tabId, place, view }, sites);
    this.#allowSite(origin);
    // Before the page says anything, or the hub would drop its first step.
    this.#announce();
    await registerFor(sites, true);
    await wakeTab(tabId, sites, this.#parts.pageState());
    requests.listen();
    if (!isNew) return "started";
    hub.want(true);
    void microphone.warm().catch(() => undefined);
    void voice.warm(this.#parts.language());
    return "started";
  }

  #join(tab: SessionTab & KeptSession["last"], sites: string[]): void {
    const { memory } = this.#parts;
    const { session } = memory.now;
    const { id, place, view } = tab;
    const here = { currentTab: id, last: { place, view } };
    if (session) {
      const others = session.tabs.filter((one) => one.id !== id);
      memory.change({ sites, session: { ...session, ...here, tabs: [...others, tab] } });
      return;
    }
    const fresh = { origin: place.origin, tabs: [tab], isConfirmed: false, ...here };
    memory.change({ session: fresh, sites, pointing: false, capture: undefined, settled: undefined });
  }

  /** Also when no session is known here, because the hub may still have one. */
  async stop(): Promise<void> {
    const { hub, talk, voice } = this.#parts;
    voice.hush();
    await talk.stop("throw-away");
    hub.forget();
    hub.send({ type: "session", action: "stop" });
    await this.#end();
  }

  /** The browser or the hub ended first, or the person did. Nothing is captured after this. */
  async #end(): Promise<void> {
    const { memory, requests, microphone, voice, album, camera } = this.#parts;
    voice.hush();
    album.clear();
    camera.forget();
    const tabs = memory.now.session?.tabs ?? [];
    memory.change({ session: undefined, capture: undefined, settled: undefined, pointing: false, sites: [] });
    requests.stop();
    await Promise.all([
      ...tabs.map(({ id }) => tellTab(id, { type: "state", state: { on: false } })),
      allowedOf(memory.now.settingsSites).then((sites) => registerFor(sites, false)),
      microphone.leave().catch(() => undefined),
    ]);
  }

  /** The first state on a new connection. */
  welcomed(state: StateMessage): void {
    const { memory, hub } = this.#parts;
    if (memory.now.session) {
      if (state.state !== "off") return;
      memory.changeSession({ isConfirmed: false });
      // A new hub. It never heard of this session.
      this.#announce();
    } else if (memory.isNew && state.state !== "off") {
      // The browser was started again while the hub still waited. Nothing is captured here, so nothing may look on.
      hub.send({ type: "session", action: "stop" });
    }
    memory.isNew = false;
  }

  async heard({ state, overview }: StateMessage): Promise<void> {
    const { memory } = this.#parts;
    const { session, settingsSites, readValues, mask } = memory.now;
    const isNewList = !same(settingsSites, overview.sites);
    if (isNewList || !same(readValues, overview.readValues) || !same(mask, overview.mask))
      memory.change({ settingsSites: overview.sites, readValues: overview.readValues, mask: overview.mask });
    if (session && state !== "off" && !session.isConfirmed) memory.changeSession({ isConfirmed: true });
    if (session?.isConfirmed && state === "off") return this.#end();
    if (isNewList) await this.refreshSites();
  }

  /** The settings or the browser's permissions have changed. */
  async refreshSites(): Promise<void> {
    const { memory } = this.#parts;
    const { session, settingsSites } = memory.now;
    const sites = await allowedOf([...(session ? [session.origin] : []), ...settingsSites]);
    await registerFor(sites, session !== undefined);
    if (!session || same(sites, memory.now.sites)) return;
    memory.change({ sites });
    this.#parts.requests.listen();
    await Promise.all(session.tabs.map(({ id }) => this.look(id)));
  }

  /** A tab of the session shows a covered page, and this is it. */
  moved(tab: Required<SessionTab>): void {
    const { memory } = this.#parts;
    const { session } = memory.now;
    if (!session?.tabs.some(({ id }) => id === tab.id) || !tab.place || !tab.view) return;
    const tabs = session.tabs.map((one) => (one.id === tab.id ? tab : one));
    memory.changeSession({ tabs });
    if (session.currentTab === tab.id) this.#isAt(tab.place, tab.view);
  }

  /**
   * The hub hears of another site at once. The page's own steps come a little later, and a site that is taken out of
   * the settings in between would end the session, because the hub believes that it is still there.
   */
  #isAt(place: Place, view: View): void {
    const { memory } = this.#parts;
    const before = memory.now.session?.last.place.origin;
    memory.changeSession({ last: { place, view } });
    if (before !== place.origin) this.#announce();
  }

  /** The hub takes the session to be where the last steps were. A page that is left may send its own after the next. */
  toldFrom(origin: string): void {
    const { session } = this.#parts.memory.now;
    if (session && session.last.place.origin !== origin) this.#announce();
  }

  /** Looks where a tab of the session is now. On a site that is not covered it has no place. */
  async look(tabId: number): Promise<void> {
    const { memory } = this.#parts;
    const known = memory.now.session?.tabs.find(({ id }) => id === tabId);
    if (!known) return;
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    const origin = originOf(tab?.url);
    const place =
      tab && origin && memory.now.sites.includes(origin) ? placeOfTab(tab, memory.now.mask) : undefined;
    const { session } = memory.now;
    if (!session || JSON.stringify(place) === JSON.stringify(known.place)) return;
    const view = known.view ?? (tab && viewOfTab(tab));
    if (place && view) return this.moved({ id: tabId, place, view });
    const tabs = session.tabs.map((one) => (one.id === tabId ? { ...one, place } : one));
    memory.changeSession({ tabs });
  }

  /** The person has come to a tab of the session, or used it. */
  use(tabId: number): void {
    const { session } = this.#parts.memory.now;
    if (!session || session.currentTab === tabId) return;
    const tab = session.tabs.find(({ id }) => id === tabId);
    if (!tab) return;
    this.#parts.memory.changeSession({ currentTab: tabId });
    if (!tab.place || !tab.view) return;
    this.#isAt(tab.place, tab.view);
    // The page itself does not notice that the person is back, and the path must end where a remark is made.
    const step = { at: Date.now(), kind: "open", place: tab.place } as const;
    this.#parts.hub.send({ type: "journey", steps: [step], trouble: [] });
  }

  /** A link that opens a covered page in a new tab leads the session there. An empty new tab is the person's own. */
  opened({ id, openerTabId, pendingUrl, url }: chrome.tabs.Tab): void {
    const { session, sites } = this.#parts.memory.now;
    const origin = originOf(pendingUrl ?? url);
    if (id === undefined || !session?.tabs.some((tab) => tab.id === openerTabId)) return;
    if (!origin || !sites.includes(origin)) return;
    this.#parts.memory.changeSession({ tabs: [...session.tabs, { id }] });
  }

  async closed(tabId: number): Promise<void> {
    const { session } = this.#parts.memory.now;
    if (!session?.tabs.some(({ id }) => id === tabId)) return;
    const tabs = session.tabs.filter(({ id }) => id !== tabId);
    const [next] = tabs;
    if (!next) return this.stop();
    const currentTab = session.currentTab === tabId ? next.id : session.currentTab;
    this.#parts.memory.changeSession({ tabs, currentTab });
  }

  /** The person's click and the browser's yes allow the site. Named by its origin, so no other site is touched. */
  #allowSite(origin: string): void {
    const { memory, hub } = this.#parts;
    if (memory.now.settingsSites.some((site) => originOf(site) === origin)) return;
    const change = { path: ["sites", origin], value: { origin, readValues: false } };
    hub.send({ type: "decision", action: "change", changes: [change] });
  }

  #announce(): void {
    const { session } = this.#parts.memory.now;
    if (session) this.#parts.hub.send({ type: "session", action: "start", ...session.last });
  }
}
