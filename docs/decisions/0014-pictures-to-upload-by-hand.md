# 14. Pictures that a tracker does not take wait in a folder for a week

**Date:** 25 December 2026. **Decided by:** the person: "can we then have at least a link to the local folder where they
are so that a person can upload them?" The folder, the week and the cap are Exploroo's choice and easy to change.

Since [decision 17](0017-pictures-go-to-the-tracker.md) this is the way only for trackers that Exploroo cannot upload to.

## Why

Many trackers take only text through their connector. The pictures stayed on the computer and were deleted the moment the
issue was logged, which is the moment a person could upload them.

## What

- When an issue is logged in a tracker, its pictures are copied to `Exploroo/pictures to upload` in the home folder, in a
  folder named by day, time and title. The logged issue has a button that opens it.
- **They are the same pictures as before**, with passwords and payment fields painted over. Nothing new leaves the page
  and nothing leaves the computer.
- **They do not stay.** They are deleted after 7 days, when Exploroo starts or puts new ones there. Past the disk cap, the
  oldest go first. Files that a person put there are left alone.
- They never go into a linked project, where they could end up in its repository.
- The panel names a draft and never a path. The hub opens only a folder that it made itself.

## What it costs

- The rule that nothing is kept after delivery has this one exception. The evidence store itself is still empty then.
- If Exploroo is not started for longer than a week, the pictures stay until it is.

Verification: `left-pictures.test.ts`, `engine.evidence.test.ts`, `e2e/destinations.spec.ts`.
