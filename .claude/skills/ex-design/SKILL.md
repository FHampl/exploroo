---
name: ex-design
description: Exploroo's look, words and behaviour. Use before any change a person sees, reads or hears: panel, marks, logo, replies, errors, command line output, docs.
---

# Design

Read `docs/design/standards.md` and open the drawing closest to your screen in `docs/design/*.dc.html`.

1. **Which of the five states is this in?** Off, on, listening, thinking, waiting for you. Show it by shape and word.
2. **Is it a mark or type?** Marks are drawn on the app: red for a bug, blue for everything of the person's. Drafts and
   answers are set in type on paper.
3. **Use the tokens and the existing parts** in `packages/extension/src/design` and `src/panel/parts`. A new part needs a
   use that no existing one covers.
4. **Write the words** as a calm colleague would say them aloud. Say what was seen, with numbers. An error says what
   happened, what is safe and what to do next. No exclamation marks, no apologies, no "something went wrong".
5. **One main button** per card, in ink. Red is never a button.
6. **Check it** at 320 px and 400 px, by keyboard only, with reduced motion, with a very long title, with nothing in it,
   and with an error. Take the pictures and look at them next to the drawing.
