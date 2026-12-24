/** Starts, follows and ends a session: which tabs and sites belong to it, and what the hub is told about that. */
import type { StateMessage } from "@exploroo/protocol";
import type { StartResult } from "../panel/link.js";
import type { PageState } from "../wire/to-page.js";
import type { SessionTab } from "./memory.js";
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

  /** The panel has asked the browser for the permission already, inside the person's click. */
  async start(tabId: number, origin: string): Promise<StartResult> {
    const { memory, hub, requests, microphone, voice } = this.#parts;
    if (memory.now.session) return "started";
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab || originOf(tab.url) !== origin) return "not-here";
    const sites = await allowedOf([origin, ...memory.now.settingsSites]);
    if (!sites.includes(origin)) return "refused";
    const place = placeOfTab(tab, memory.now.mask);
    if (!place) return "not-here";
    const view = (await viewIn(tabId)) ?? viewOfTab(tab);
    const tabs = [{ id: tabId, place, view }];
    const session = { origin, tabs, currentTab: tabId, last: { place, view }, isConfirmed: false };
    memory.change({ session, sites, pointing: false, capture: undefined, settled: undefined });
    this.#allowSite(origin);
    // Before the page says anything, or the hub would drop its first step.
    this.#announce();
    await registerFor(sites, true);
    await wakeTab(tabId, sites, this.#parts.pageState());
    requests.listen();
    hub.want(true);
    void microphone.warm().catch(() => undefined);
    void voice.warm(this.#parts.language());
    return "started";
  }

  /** Also when no session is known here, because the hub may still have one. */
  async stop(): Promise<void> {
    const { hub, talk, album, voice } = this.#parts;
    voice.hush();
    await talk.stop("throw-away");
    hub.forget();
    hub.send({ type: "session", action: "stop" });
    album.clear();
    await this.#end();
  }

  /** The browser or the hub ended first, or the person did. Nothing is captured after this. */
  async #end(): Promise<void> {
    const { memory, requests, microphone, voice } = this.#parts;
    voice.hush();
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
    const isCurrent = session.currentTab === tab.id;
    memory.changeSession({ tabs, ...(isCurrent && { last: { place: tab.place, view: tab.view } }) });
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
    if (session.tabs.some(({ id }) => id === tabId)) this.#parts.memory.changeSession({ currentTab: tabId });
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

  /** The person's click and the browser's yes allow the site. Added at the end, so the other sites keep what they have. */
  #allowSite(origin: string): void {
    const { memory, hub } = this.#parts;
    const { settingsSites } = memory.now;
    if (settingsSites.some((site) => originOf(site) === origin)) return;
    const path = ["sites", String(settingsSites.length)];
    hub.send({ type: "decision", action: "change", changes: [{ path, value: { origin } }] });
  }

  #announce(): void {
    const { session } = this.#parts.memory.now;
    if (session) this.#parts.hub.send({ type: "session", action: "start", ...session.last });
  }
}
