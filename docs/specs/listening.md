# Listening that stays on

**Goal.** The tester turns listening on once and just talks while using the app. What they say becomes separate bugs,
improvements and questions. Asked for by the person on 25 December 2026, with: a separate switch for marking by click,
so that pages can be changed while talking, and a wave that moves with the voice.

**Out of scope.** Spoken replies while listening (the open microphone would hear them). Voice activity detection in the
browser. Changing how a typed remark or a held remark works.

**Decisions** (made by the build, all easy to reverse)

- The talk button is a switch: one press on, the next off. A tap on the talk key does the same, and holding the key
  still records one remark.
- The hub cuts at a pause, because it knows when words stop coming. A loud room does not fool it, as sound level would.
- A pause is 2 s without a new word. Without any word the hub also cuts after 15 s and on a change of page, so that a
  remark is always about the page it was said on. Such an empty stretch leaves nothing behind.
- While listening, a click reaches the app unless **Point** is on. While the key is held, a click marks, as before.
- Replies to what was heard while listening are written, not spoken.

**Done when** `pnpm check && pnpm test:e2e` pass with the tests titled `[TLK-7.x]`, and a recording with two faults and
a pause, played into the real extension, gives two drafts.

**One-way doors.** Protocol: remark phase `listen`, hub message `cut`, both additive. The remark journal gets an optional
field. No new permission.
