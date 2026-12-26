/** What most tests start from: a shop, a settings file, a disk that survives a restart, and a picture. */
import type { Abilities, EvidenceMessage, FromSurface } from "@exploroo/protocol";
import type { JsonObject } from "../../policy/same-json.js";
import { MemoryDelivered, MemoryDrafts, MemoryEvidence, MemoryRemarks } from "./stores.js";

export const SHOP = "https://shop.test";
export const ALL: Abilities = {
  console: true,
  network: true,
  picture: true,
  outline: true,
  microphone: true,
};
export const NO_PICTURES: Abilities = { ...ALL, picture: false };

const TRACKER = {
  kind: "connector",
  label: "Tracker",
  heldBy: "exploroo",
  server: { command: "tracker-mcp" },
  tool: "create_issue",
  fields: { title: { text: "{title}" }, body: { text: "{happened}" } },
};

/** A settings file as a person would have it after choosing an AI, a tracker and a site. */
export const SETTINGS: JsonObject = {
  ai: "robot",
  ais: {
    robot: { via: "agent", label: "Robot", command: "robot" },
    second: { via: "agent", label: "Second", command: "second" },
  },
  destination: "tracker",
  destinations: { tracker: TRACKER, notes: { kind: "file", label: "Notes", path: "notes/issues.md" } },
  sites: [{ origin: SHOP }],
};

/** What survives a restart of the hub. Hand the same one to a second rig. */
export class Disk {
  readonly drafts = new MemoryDrafts();
  readonly remarks = new MemoryRemarks();
  readonly evidence = new MemoryEvidence();
  readonly delivered = new MemoryDelivered();
  settings: JsonObject = SETTINGS;
  /** How often a hub was started on this disk. */
  boots = 0;
}

/** A picture as a surface sends it for a `need`: masked there, with a small one for the panel. */
export function pictureFor(
  need: { id: string },
  more: Partial<Extract<EvidenceMessage, { kind: "picture" }>> = {},
): FromSurface {
  const thumbnail = "data:image/jpeg;base64,AAAA";
  const size = { width: 1000, height: 600 };
  return {
    type: "evidence",
    kind: "picture",
    needId: need.id,
    format: "image/png",
    data: "AAAA".repeat(100),
    ...size,
    thumbnail,
    masked: 1,
    ...more,
  };
}
