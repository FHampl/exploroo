# Building together

How several people or agents work in this checkout at the same time.

- Each writer owns one folder. Read anything, write only there. Shapes in `packages/protocol` and ports in
  `packages/core/src/ports.ts` have one owner, the lead. Need a change there? Ask, with the exact shape.
- No git commands that change anything. The lead commits.
- Check only your part while others are mid-work:
  `pnpm exec vitest run <folder>`, `pnpm exec biome check --write <folder>`, `node scripts/standards.mjs <files>`,
  `pnpm exec tsc -p packages/<name> --noEmit`. An error in someone else's folder is not yours to fix.
- New dependency? Ask the lead. `pnpm install` changes files for everyone.
- Follow `/ex-feature` in `.claude/skills`. Test titles start with the criterion ids they prove.
