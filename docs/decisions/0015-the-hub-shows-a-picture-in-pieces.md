# 15. The hub can show a picture to the panel, in pieces

**Date:** 26 December 2026. **Decided by:** the person: "screenshots have to be downloadable / openable for preview from
the extension". Sending in pieces and keeping two sizes are Exploroo's choice and easy to change.

## Why

The panel had only a thumbnail. The picture itself lies with the hub, and the architecture said that large items flow
only from the surface to the hub, because the browser takes at most 1 MB at once from the hub.

## What

- A press on a small picture asks the hub for it (`see-picture`). The hub answers with `picture` messages of at most
  500,000 characters each. The panel puts them together and keeps the picture only while it is shown.
- The hub finds the file from its own record of the draft. The panel names a draft and a picture, never a path.
- Only the panel can ask. The tested page cannot, and the AI has no tool for it.
- A picture is kept at the screen's resolution. The AI's copy of at most 1,000 px lies beside it and goes with it.

## What it costs

- One more message kind, and large items now flow from the hub too, on a person's press only.
- More disk while remarks wait, inside the same cap. More bytes to a tracker or a plug-in that takes pictures.

Verification: `engine.evidence.test.ts`, `picture.test.ts`, `e2e/pictures.spec.ts`.
