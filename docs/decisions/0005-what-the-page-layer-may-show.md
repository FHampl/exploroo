# 5. The page layer shows only what the page already has

**Date:** 24 December 2026. **Decided by:** Claude, from the live results in `spikes/pointing/RESULT.md`.

- A page can read text inside a closed shadow root. The layer's content is therefore `inert`, and it shows element names
  and mark numbers only. Your words and the drafts appear in the panel, never in the page.
- The content script is registered at `document_start` for allowed sites. A page that was open before you allowed its
  site is asked to reload, because it could switch the layer off.
- The worker paints masks before marks, and paints over every frame that does not answer.
- The picture goes to the AI with the card by default. The card alone could not name chart bars and nameless icon buttons.

Verification: the hostile page tests in `e2e` and the pointing eval in `packages/testkit`.
