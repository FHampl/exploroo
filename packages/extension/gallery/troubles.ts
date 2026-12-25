/** What a session uses when a part of it is not in order. */
import { overview } from "./fixtures.js";

export const broken = overview({
  ai: {
    ...overview().ai,
    health: {
      ready: false,
      says: "Claude Code is signed out.",
      fix: "Run claude in a terminal and sign in. Your remark is kept.",
    },
  },
});

export const signedOut = overview({
  destination: {
    ...overview().destination,
    health: {
      ready: false,
      says: "Team tracker needs a sign-in.",
      fix: "Run `exploroo connect team` in a terminal.",
    },
  },
  voice: { language: "en", health: { ready: false, says: "The English voice is not on this computer yet." } },
});

export const unenforced = overview({ destination: { ...overview().destination, approval: "not-enforced" } });

/** Everything works, and the better voice is not here yet. */
export const notNatural = overview({
  voice: { ...overview().voice, natural: { megabytes: 360, voices: [] } },
});
