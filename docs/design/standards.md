# Design standards

The app you test is the typed page. Exploroo is the pen. The drawings are in this folder (`*.dc.html`), and the live
canvas is https://claude.ai/artifact/84k98pnUHQGjvTEEKjBNLQ. The values live in one place,
`packages/extension/src/design/tokens.css`. `pnpm standards` fails on a colour or a font written anywhere else.

## Colour

| Token | Value | Use |
|---|---|---|
| `--paper` | `#fbfaf7` | The sheet: panel and cards |
| `--card` | `#ffffff` | A draft or an approval on the sheet |
| `--ink` | `#1a1b1f` | Text, and the one main button |
| `--red-pen` | `#b4301f` | A bug, or the dot that shows it is on. Nothing else |
| `--blue-ink` | `#1c3aa9` | Your words, improvements, the pointer, links |
| `--margin` | `#e9a7a0` | The margin line on the left |
| `--pencil` | `#5a5d66` | Labels, questions, facts from the app |
| `--rule` | `#e3e4e8` | Dividers |
| `--edge` | `#b9bcc4` | Borders of secondary buttons |

## Type

- `--serif`: Charter, then Sitka Text, Cambria, Georgia. All reading text. Nothing is downloaded.
- `--mono`: facts taken from the app, such as addresses, element names and counts.
- The handwriting is in the logo only, shipped as drawn outlines, never as a font for live text.
- Labels are 11 px capitals with 0.08em spacing. Body is 15 to 17 px. A draft title is 18.5 px bold.

## Marks

| Mark | Means |
|---|---|
| Red circle, drawn by hand around the exact thing | A bug |
| Blue underline, two strokes | An improvement |
| Pencil wave under the thing | A question |
| Numbered tag, red or blue like its mark | Ties the mark to your words, in order |
| Blue outline with a mono label | What you point at, named before you mark it |
| Tally strokes | Drafts waiting for you |

Kind words: bug circled in red pen, improvement in blue ink, question in pencil, always italic.

## States

Off: hollow ring. On: red dot. Listening: red dot with a ring. Thinking: three ink dots. Waiting for you: tally.
Each state has its shape and its word, so colour is never the only sign. While a session is on, the state is visible
in the page and in the panel.

## Voice

Polite honesty over a fake smile. Say what was seen, with the numbers, short enough to say aloud. When unsure, say so.

- "They differ by 30.00, which is exactly the delivery line." Not "Oops! Something looks a little off."
- "I could not reach your tracker. The draft is safe here." Not "Something went wrong."

An error says what happened, what is safe, and what to do next.

## Motion

A mark is drawn once in 250 ms and holds still. The red dot breathes only while the microphone is open. A new draft
slides in from the margin.

A conversation is alive while somebody is in it: the line moves in blue with your voice and in ink while Exploroo talks,
a new remark or answer rises into place, the sentence being said is underlined as it is said, and the dots of thinking
take turns. Each stops with what it stands for. Nothing else moves, and with reduced motion nothing moves at all.

## Conversation

Your words are blue and italic, on the right, straight on the paper. Exploroo's stand on the left in a note drawn in ink
with a tail. Everything stays open and the newest is in view. A draft is a printed card, never a note.

## Settings

One short list that fits the panel without scrolling. A line says what it is and how it is now, so most visits end
without opening anything. One line is open at a time. What needs doing says "Not ready" and is open from the start. A
wait is always told, and so is an answer that did not come.

## Never

Emoji, confetti or a mascot. Red for anything but a bug and the dot. Handwriting in text you need to read. A mark that
keeps moving over the app. An approval inside the page under test.

## Access

Text contrast 4.5:1. Targets at least 44 px high. Real `button`, `a`, `input` and `label` elements. Every control
reachable by keyboard with a visible focus ring in blue ink. New drafts and state changes announced politely.
