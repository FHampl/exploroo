/** The settings file: what is in force, who may change what, and how a project narrows it. */
export { type BookOptions, type Outcome, SettingsBook } from "./book.js";
export type { PastChange, ShownChange } from "./history.js";
export { narrow, type ProjectFile, type ProjectSettings, readProject } from "./narrow.js";
export { defaultSettings } from "./read.js";
export { jsonSchema } from "./schema.js";
export { type Zone, zoneOf } from "./zones.js";
