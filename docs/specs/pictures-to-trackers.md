# Pictures that go to the tracker

**Goal.** Where a tracker takes files through its connector, a logged issue gets its pictures without the person
uploading them. Asked for by the person on 30 December 2026: their tracker "allows sending pictures through its mcp",
could Exploroo "plug into that? This would be beneficial with more of the tools".

**How trackers do it.** The connector has two tools. One gives a link for one file, by its name, type and size. The file
is sent to that link with a PUT, outside the connector. The other tool attaches what was sent to the issue. So no
picture passes through a tool call, and an AI that holds the connector never has to copy one.

**Out of scope.** Tools that take the bytes themselves or a path on disk, links that want a form or a POST, uploads in
parts, files other than the pictures of the issue, and pictures inside the text of the issue.

**Decisions** (made by the build, open for the person to change)

- The two tools are looked up when the person presses **Upload** on a logged issue, and used only after a yes, as with
  changes (decision 16). From then on the pictures of every new issue there follow by themselves.
- What will follow is part of the exact text of a draft, so an approval covers it.
- The issue is logged first. An upload that fails takes nothing away: the folder and its button stay (decision 14).
- The hub sends the file itself, and only to a public https address that the tracker gave for this one picture
  (decision 17).

**Done when** `pnpm check && pnpm test:e2e` pass with the tests titled `[SPD-3.f]`, `[CHO-2.k]` and `[SEC-3.c]`.

**One-way doors.** Settings: optional `pictures` on a connector. Protocol: optional `upload` on a draft and the decision
`send-pictures`. All additive. An older Exploroo refuses a settings file that uses it.
