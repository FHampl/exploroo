# Code standards

Every line here is checked by a command. `pnpm check` runs them all and CI runs the same command.

| Standard | Checked by |
|---|---|
| A file does one job in at most 250 lines (tests 350) and starts with one sentence saying which | `scripts/standards` |
| A function has at most 60 lines, 4 parameters and a cognitive complexity of 12 | `biome.json` |
| No `any`, no non-null `!`, no default exports, no import cycles, no unused code, no `console` | `biome.json` |
| Strict TypeScript, unchecked index access and exact optional properties included | `tsconfig.base.json` |
| `protocol` is schemas, `core` does no I/O, the page layer has no dependencies, the hub's list is closed | `IMPORTS` in `scripts/standards/rules.mjs` |
| Network, processes, disk and OS checks each live in one place | `ONLY_HERE` in the same file |
| Colours and fonts come from the design tokens. No emoji | `scripts/standards` |
| No tracker is named in product code | `scripts/standards` |
| Every acceptance criterion has a test or a verification record | `pnpm trace --strict` before a release |
| Size, speed, card and disk budgets | `pnpm budgets` |

What no check can decide:

- **Names say what a thing is for.** Write code that reads without comments. A comment gives a reason, never a repeat.
- **Validate at the edge, trust inside.** Parse every message, file and tool result with its schema where it arrives.
- **Errors are for the person.** Say what happened, what is safe and what to do next. Never swallow one.
- **No speculation.** No interface with one implementation, no setting nobody asked for.
- **Tests name a real bug they would catch.** Fakes stand only at the outer edge: browser, AI, connector, clock.
