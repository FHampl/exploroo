/** Every English word the panel says, gathered here so another language can take its place. */
import { DRAFT_WORDS } from "./words/drafts.js";
import { SESSION_WORDS } from "./words/session.js";
import { SETTINGS_WORDS } from "./words/settings.js";

export const WORDS = { ...SESSION_WORDS, ...DRAFT_WORDS, settings: SETTINGS_WORDS };
