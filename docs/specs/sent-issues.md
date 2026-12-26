# Opening and changing issues that were sent

**Goal.** With approval switched off, an issue leaves before the person has read it. They can open it in the panel, see
what was sent, and change it where the destination allows that. Asked for by the person on 26 December 2026: "when we
have the auto-send, we should be able to 'open' the sent issues in the ui to see what was sent and we should be able to
edit the sent ones where possible".

**Out of scope.** Issues from before the last Stop, changing a sent issue by talking, pictures, deleting an issue,
comments and status in the tracker, reading what others changed there.

**Decisions by the person**

- Save changes the issue at once. Only the first change in each tracker shows the exact call before it goes.
- Sent issues stay until Stop. Nothing new is stored on the computer.

**Decisions by the build** (see decision 16)

- A change always needs the person's own press, also where approval is switched off. The AI has no way to ask for one.
- "Where possible" is: a Markdown file while the issue still stands in it as Exploroo wrote it, the report of this
  session, and a tracker that has a tool of its own for changing an issue and said which issue it had made.
- How a tracker changes an issue is looked up at the first **Edit**, and used only after the person's yes.
- Only fields that changed are sent. What the tracker has no field for stays as it was, and the panel names it.

**Done when** `pnpm check && pnpm test:e2e` pass with the tests titled `[ISS-7.a]` to `[ISS-7.e]`.

**One-way doors.** Settings: optional `changes` on a connector. Protocol: optional `changing` and `change` on a draft,
decisions `change-issue`, `send-change`, `drop-change` and `learn-changes`. All additive. No new permission.
