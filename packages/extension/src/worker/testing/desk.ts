/** A desk for unit tests: the real memory and album, and a hub, camera and store that only remember. */
import type { FromSurface } from "@exploroo/protocol";
import { Album } from "../album.js";
import type { How, Taken } from "../camera.js";
import type { Desk } from "../marks.js";
import { type KeptSession, Memory } from "../memory.js";
import type { Shot } from "../paint.js";

export const view = { width: 100, height: 50, scale: 1 };
export const placeAt = (name: string) => ({
  origin: "http://a.test",
  address: `http://a.test/${name}`,
  title: name,
});

/** Two tabs, one in each window. The person used the second one last. */
export const twoTabs = (): KeptSession => ({
  origin: "http://a.test",
  tabs: [
    { id: 1, place: placeAt("orders"), view },
    { id: 2, place: placeAt("quotes"), view },
  ],
  currentTab: 2,
  last: { place: placeAt("quotes"), view },
  isConfirmed: true,
});

export const shotOf = (tabId: number, marks: number[] = [], bytes = 10): Shot => ({
  picture: new Blob([`tab ${tabId}`.padEnd(bytes)]),
  view,
  marks: marks.map((number) => ({ number, box: { x: 0, y: 0, width: 1, height: 1 } })),
  masked: 0,
});

/** Like the browser's store, which gives copies. */
export function fakeStore() {
  const held = new Map<string, string>();
  return {
    held,
    get: async (key: string | null) => {
      const names = key === null ? [...held.keys()] : [key].filter((name) => held.has(name));
      return Object.fromEntries(names.map((name) => [name, JSON.parse(held.get(name) ?? "null")]));
    },
    set: async (values: object) => {
      for (const [name, value] of Object.entries(values)) held.set(name, JSON.stringify(value));
    },
    remove: async (name: string | string[]) => {
      for (const one of [name].flat()) held.delete(one);
    },
  };
}

export const packing = {
  pack: async ({ picture }: Shot) => picture.text(),
  unpack: (text: string) => new Blob([text]),
};

export interface TestDesk {
  desk: Desk;
  store: ReturnType<typeof fakeStore>;
  memory: Memory;
  album: Album;
  /** The tabs a picture was asked of. */
  pictured: number[];
  /** How each picture was asked for. */
  hows: How[];
  sent: FromSurface[];
}

export async function deskWith(session: KeptSession | undefined = twoTabs()): Promise<TestDesk> {
  // Pages are told things and never answer here.
  Object.assign(globalThis, { chrome: { tabs: { sendMessage: async () => undefined } } });
  const store = fakeStore();
  const memory = new Memory(store as never, () => undefined);
  await memory.ready;
  memory.change({ session, sites: ["http://a.test"] });
  const sent: FromSurface[] = [];
  const pictured: number[] = [];
  const hows: How[] = [];
  const shoot = async (tabId: number, how: How = "now"): Promise<Taken> => {
    hows.push(how);
    pictured.push(tabId);
    return { ok: true, shot: shotOf(tabId) };
  };
  const album = new Album(store, packing);
  await album.ready;
  const desk = {
    memory,
    album,
    camera: { shoot, next: () => undefined, forget: () => undefined },
    hub: { send: (message: FromSurface) => void sent.push(message), forget: () => undefined },
    frames: { toWindow: async (_at: unknown, box: unknown) => box },
    catchUp: async () => undefined,
  } as unknown as Desk;
  return { desk, store, memory, album, pictured, hows, sent };
}
