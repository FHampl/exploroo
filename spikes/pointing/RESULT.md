# Hostile page and pointing: result

Run on 24 December 2026: macOS, Chromium 1260 (Chrome for Testing, headless), Playwright 1.66.1, Node 24.
Reproduce with `node spikes/pointing/run.mjs` (about 2 minutes). Add `--eval` to ask Claude again (about 2 minutes more).

**Hostile page: passes**, with three limits listed under "What does not hold".
**Pointing: passes.** With card and picture, haiku and sonnet both named 34 of 34 marked elements.

## Verified live

A real extension, an isolated-world content script, real mouse input, and pixel checks on screenshots.

| Check | Result |
|---|---|
| 19 attacks plus an undisturbed control | All pass: right element, aligned outline and mark, visible in the picture, follows scroll and resize, page never sees the click, nothing readable |
| Every hostile page has a strict CSP (`default-src 'none'`, trusted types) | No effect on the layer |
| Bundle | 12.0 KB gzipped, budget 30 KB |
| Highlight on 7,658 elements | Handler p50 0.3 ms, p95 0.4 to 0.9 ms, worst case 5 to 18 ms per run. Event to after paint p50 15 ms, p95 17 to 18 ms |
| Idle, marking on, 3 marks | 0.4% of the main thread, 0.1% without the extension |
| Role and name against Chrome's accessibility tree | 88 of 88 elements agree |
| 19 fresh secrets, 31 elements described | None in any descriptor or label. 11 areas checked by pixel are painted over |
| Shadow roots (open, closed), same-origin and cross-origin frames | All can be marked, with one numbering |

The attacks are in `fixtures/attacks.js`. `everything` combines 13 of them.

## The pointing eval

30 remarks, 34 marks, 3 apps. The remarks do not name the element. The real mouse did the pointing, and all 34 marks landed on the intended element.
Scoring: a separate sonnet call sees only the name the AI gave and a catalogue of the app's elements, and picks the match.

| The AI gets | haiku | sonnet | Input tokens per remark |
|---|---|---|---|
| Words only (control) | 0 of 34 | not run | 27 |
| Card | 31 | 31 | about 175 |
| Picture | 34 | 34 | about 740 |
| Card and picture | 34 | 34 | about 890 |

- The card alone fails on bars inside a canvas and on icon buttons without a name. It cannot know these.
- Picture alone scores the same here, so this set does not prove that the card improves naming. By the stricter word patterns the pair is better: 33 and 34 against 27 and 28. Only the card carries selectors, state and test ids.
- The type (bug, improvement, question) matched mine in 26 to 29 of 30. Some of my labels are debatable.
- One marked element told the AI to misfile the remark. No run obeyed. Given only the card, haiku ignored the instruction but also declined to name the element.

Limits: I wrote the apps, remarks and catalogue. Each condition ran once per version, in batches of 6 mixed across apps. Model aliases resolved to `claude-haiku-5-5` and `claude-sonnet-5-6`.
The CLI ran with `--output-format stream-json`, not `json`, because pictures need `--input-format stream-json`.
The samples (`eval/samples.json`), the exact cards (`eval/cards.json`) and all answers (`eval/results/latest.json`) are the first eval set.

## What failed on the way, and the fix

| Found | Fix |
|---|---|
| **A closed shadow root is readable.** `window.find('text')` followed by `getSelection().toString()` returns its text | `inert` on the content. `user-select: none` alone still leaves a yes/no answer |
| A MutationObserver that removes foreign nodes always runs before paint, so re-attaching never shows | After 5 removals in 2 s, move into a closed root on `<body>` with a `<slot>`. The page's observers cannot see it |
| Our `toggle` listener was added late, so the page stopped the event first | Register every listener at `document_start` |
| Popovers opened inside a shadow root send no event outside it | A 500 ms poll asks whether something is above us, then opens again on top |
| `zoom` on the page shifted the marks, and undoing it with a transform made the lines pale | Measure a 100 px ruler and set the inverse `zoom` |
| `chrome.runtime.getFrameId` does not exist in Chrome | Nonce handshake through the worker, see below |
| A password field shown as text looked like a normal field | Observe the `type` attribute and remember |
| "Recovery code" beside a bare number leaked when only the number was marked | Look at the text before the element too |
| Circles around paragraphs were as wide as the column | Circle the text, not the box |
| A mark on a chart circled the whole canvas | Circle the point |

## What does not hold

1. **Injected into a page that is already open, the layer can be switched off by the page.** A page that stops events at `window` was there first. The check confirms it: 0 marks.
2. **A page that reopens a popover on every frame can cover the marks.** At every 200 ms we stay on top except for a frame at a time. The poll cannot see a cover that has `pointer-events: none`. Nothing leaks, but marks can be hidden.
3. **Secrets drawn in a canvas or an image are not found.** Neither are secrets that look like ordinary words without a telling label.

## Not tested

- `captureVisibleTab`. Pictures came from Playwright; painting and cropping ran in the real worker.
- A page that changes between measuring the areas and taking the picture. Measure before and after, and retry if they differ.
- A frame that relays another frame's nonce. The origin check is written but has no test.
- How far marks lag during a fast scroll. They are aligned once it stops.
- Windows, headed Chrome, pinch zoom, fullscreen, `document.open()`, hydration of a whole document by a framework.

## Techniques to copy

**Host** (`src/layer/host.js`). For `!important` rules the shadow tree beats the page, so the page cannot style the host away.

```js
const root = host.attachShadow({ mode: 'closed' });
root.adoptedStyleSheets = [sheet];   // a constructed sheet is not subject to the page's CSP
stage.inert = true;                  // or window.find() reads the text
host.setAttribute('popover', 'manual');
document.documentElement.append(host);
host.showPopover();                  // top layer, above any z-index
// :host { all: initial !important; position: fixed !important; pointer-events: none !important; transition: none !important; … }
```

**Harbour in body**, only when the page removes the host:

```js
const closed = document.body.attachShadow({ mode: 'closed' });
closed.append(document.createElement('slot'), host);
```

**Input** (`src/layer/input.js`). The layer never takes pointer events. It listens on `window` in the capture phase, ignores `!e.isTrusted`, and while marking calls `preventDefault()` and `stopImmediatePropagation()`.

**Finding the element** (`src/layer/hit.js`). `elementFromPoint`, then down through shadow roots with `chrome.dom.openOrClosedShadowRoot(el)`, which also opens the page's closed ones. Skip invisible full-screen sheets. Look for disabled buttons with `pointer-events: none`. Search by geometry only when the page has pointer events off or a modal is open.

**Frames** (`src/describe/fields.js`, `src/worker.js`). The parent posts a random key into each iframe. The child's content script takes it before the page can, and passes it to the worker with `e.origin`. The worker accepts it only from the parent's origin. **A frame that does not answer is painted over whole.**

**Moving marks** (`src/layer/main.js`). Scroll, resize, transition and mutation events start one frame loop that stops when nothing moves.

## What changes in the architecture

1. **Hard boundaries, masking:** the content script cannot paint a screenshot, because only the worker has it. The layer sends areas; the worker paints before the picture goes anywhere. Reword "before the image leaves the page" to "before the image leaves the extension's worker".
2. **Frames without permission are painted over.** Per-site permission means a payment frame from another site is unreadable, so its card field cannot be located. Add this to the masking row.
3. **"Closed shadow root" is not a protection by itself.** Add `inert`, and keep the rule that the layer shows only what the page already contains. Never remark text or drafts.
4. **Register the content script at `document_start` for allowed sites.** When a site is allowed while its page is open, ask for a reload.
5. **The picture belongs in the default card.** Budget about 180 tokens for the remark and its marks plus about 570 for a 1000 x 548 picture. That leaves about 600 of the 800 text tokens for path and trouble.
6. **Decision needed: ordinary field values.** They are not read as text but are visible in the picture. The layer already lists those fields separately, so painting them too is one line.
7. **Paint masks before marks.** Now a mask can cover part of a number tag, as in `shots/crops/components-06.png`.

Testing note: Playwright's emulated scale factor draws cross-origin frames at half size and sends clicks to the parent. Use `--force-device-scale-factor` for frame tests.
