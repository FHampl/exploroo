/** From an approved draft to an issue: approvals, fields, layouts and the desk that sends. */
export { type ApprovalRecord, Approvals } from "./approvals.js";
export { canBeForChanges, changeToolBeside, type ToolShape } from "./change-tool.js";
export { checkFields } from "./check-fields.js";
export { DeliveryDesk } from "./desk.js";
export type { Courier, DeskOptions, Journal, JournalEntry } from "./desk-ports.js";
export { type FillOptions, fillFields } from "./fill-fields.js";
export { type DraftParts, type Fingerprint, fingerprintDraft, sealDraft } from "./fingerprint.js";
export type { UploadLink } from "./picture-call.js";
export { type PictureTools, pictureToolsAmong } from "./picture-tools.js";
export { draftMaterial, type PluginDestination } from "./plugin-material.js";
export { type Prepared, prepareDelivery } from "./prepare.js";
export { type ProposedMapping, proposeMapping } from "./propose-mapping.js";
export { DEFAULT_TEMPLATE, type Layout, type ReportSession, renderMarkdown, renderReport } from "./render.js";
export { staysBehind } from "./stays-behind.js";
export { picturePath } from "./values.js";
