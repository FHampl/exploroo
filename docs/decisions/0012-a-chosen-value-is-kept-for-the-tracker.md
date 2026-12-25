# 12. A value chosen for a refused issue is kept for the tracker

**Date:** 25 December 2026. **Decided by:** Claude, after the person asked for "better configurability and error logging
for this, so that the user can tweak it and make it work for them", and for a probe when a connector is first picked.

## Why

Hosted trackers let a team add its own required fields. The description of the tool does not name them. They show up
only in the refusal of the first real issue, as a wall of JSON, and there was nowhere to put a value for them.

## What

- The refusal is read by its shape, never by the name of a tracker: which field, why, and which values it lists. The
  whole answer stays on the draft, folded. What cannot be read is shown as it came.
- The person picks or types a value on the draft. It becomes part of the mapping of that tracker, so every later issue
  has it. Choosing sends nothing. The draft shows its new exact text and needs a new approval.
- A mapping may hold data besides text: `{ "value": … }` next to `{ "text": … }`. Texts inside data are filled in like
  any other. `says` keeps the words the person saw, since the tracker wants ids.
- A tracker may call a field one thing in its answer and another in its tool, such as "Issue Type" and `issueTypeName`.
  The value goes to the field that is already sent, in the form that one takes.
- A field the tool does not describe goes into the one open group of the tool, such as "additional fields". Where there
  is none, nothing is changed and the reply says so.
- After a tracker is picked, a test issue is one press away. It is an ordinary draft that says what it is. There is no
  silent probe: creating something in a tracker is a side effect, and only an approval allows one.

## What it costs

- The settings schema has a second form of a mapping. An older Exploroo refuses a file that uses it.
- A value is the same for every issue. One that depends on the issue needs a placeholder, typed in the settings.
- With a connector that only the AI holds, the first value takes one look by the AI, some seconds.

Verification: `engine.refusals.test.ts`, `read-refusal.test.ts`, `refused.spec.ts`, `scripts/live-refused.mjs`.
