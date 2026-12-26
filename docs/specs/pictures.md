# Sharp pictures that you can open

**Goal.** A screenshot is as sharp as the screen it was taken on, and can be looked at and downloaded from the panel.
Asked for by the person on 26 December 2026: "screenshots have to be downloadable / openable for preview from the
extension. They also were quite low res from what I've seen, can we take them at the screen resolution?"

**Out of scope.** A larger crop, a sharper thumbnail, keeping pictures any longer than before, editing a picture.

**Decisions** (made by the build, all easy to reverse)

- The picture that is kept, delivered and left for upload has the screen's own pixels. It is cropped around the marks as
  before. The AI still gets at most 1,000 px (CTX-3.c), so the surface sends that copy beside the picture.
- A picture whose PNG would pass what one message takes is sent as a JPEG of the same size in pixels.
- In the panel, a press on a small picture shows it in the card, with **Open full size** and **Download**.
- A logged issue keeps these while Exploroo still has the file: beside a file or report, or in the folder to upload.
- The hub sends a picture to the panel in pieces, because the browser takes at most 1 MB at once (decision 15).

**Done when** `pnpm check && pnpm test:e2e` pass with the tests titled `[CTX-3.d]` and `[CTX-3.e]`.

**One-way doors.** Protocol: decision `see-picture`, hub message `picture`, optional `forAi` on a picture's evidence,
all additive. Evidence store: a second file for the AI's copy. Content security policy of the extension's pages: images
may also come from `blob:`. No new permission.
