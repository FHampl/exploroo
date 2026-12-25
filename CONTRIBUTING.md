# Contributing

Thank you for helping. Bugs, ideas and pull requests are all welcome.

1. For anything larger than a small fix, open an issue first, so that we agree on the direction before you spend time.
2. Fork the repository and make a branch.
3. Install and check. You need Node 24 and pnpm.

   ```bash
   pnpm install
   pnpm check
   ```

4. Open a pull request against `main`. Say what changes for the person using it and how you proved it.

Every pull request needs an approval from the maintainer before it is merged. A new push after an approval needs a new one.

`CLAUDE.md` explains the layout and the way of working. `docs/standards.md` has the code rules, and `pnpm check` enforces
them. Anything a person sees or hears follows `docs/design/standards.md`.

Never put real passwords, tokens or customer data in code, tests, recordings or screenshots.

Contributions are accepted under the [Apache License 2.0](LICENSE), the same licence as the project.
Security problems go through [SECURITY.md](SECURITY.md), not a public issue.
