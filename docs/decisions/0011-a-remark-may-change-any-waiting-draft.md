# 11. A remark may change any draft that waits

**Date:** 25 December 2026. **Decided by:** Claude, after the person said "change the priority to P one" and got a second
draft. Replaces the rule that only a draft chosen in the panel could be changed.

- **The AI decides which draft is meant, from the person's words.** A spoken remark never carried the choice made in the
  panel, so every change asked for by voice was refused, and the AI made a second draft in its place.
- **It changes the text as it is now.** An AI that has not seen the current text, such as after an edit by hand, gets it
  first and hands the draft in again.
- **The person sees it and can take it back.** The conversation names the draft that changed, with an undo, because it
  may not be the one in view.
- **What protects the person stays the same.** The changed text has a new fingerprint, so an approval of the old text
  sends nothing. A draft that is on its way or logged cannot be changed.

Cost: page text that fools the AI could make it rewrite a waiting draft. It could already add drafts. Neither leaves
without an approval of exactly that text.

Verification: `engine.rewrites.test.ts`, `engine.security.test.ts`, `scripts/live-change.mjs`.
