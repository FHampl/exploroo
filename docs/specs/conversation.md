# A real conversation

**Goal.** The tester talks, hears an answer, and approves without touching anything, with all of it in view. Asked for
by the person on 25 December 2026: approve by speaking, spoken replies while listening, a conversation that need not be
unpacked, livelier to look at.

**Out of scope.** Settings, sites and plug-ins by voice. Orders in other languages than English. Cancelling the echo of
the speaker.

**Decisions** (the wish is the person's, the rest made by the build)

- Orders: `docs/decisions/0008-approving-by-voice.md`.
- While Exploroo speaks, the microphone passes on silence, or it would answer itself. It learns from a
  whole sentence how loud it comes back. From then on someone twice as loud stops it, and is heard from the first word.
  With headphones a normal voice is enough. Being cut off by itself is worse than not being interrupted, so the first
  sentence, and the one after an interruption, are always said to the end. Skip works at any time.
- A reply waits for a pause. It is never said over the person.
- Each remark while listening gets a picture of its own, taken after its words. Before, the first picture of the page was
  used again as long as the page's structure was the same, which a map or a list that loads late does not change.
- Words being said stand beside the microphone, so that the draft one is about to approve does not move.

**Done when** `pnpm check && pnpm test:e2e` pass with the tests titled `[TLK-8.x]` and `[TLK-9.x]`, and a recording that
names a fault and then says "approve it" ends as an issue without a press.

**One-way doors.** Protocol: hub message `order`, decision `pass`, and `spoken` on two decisions, all additive. No new
permission.
