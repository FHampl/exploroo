# Exploroo

*Exploro: I explore, I test.*

Test your app and say what you see. Exploroo watches with you: it knows the page, the thing you point at and how you got
there. Your AI turns each remark into an issue, you approve it, and it lands in your tracker.

- **Talk or point.** Turn listening on and speak, or mark something and type. Speech becomes text on your computer.
- **Any AI.** The agent you already have (Claude Code, Codex, Grok Build), or a model with your own API key.
- **Any destination.** A Markdown file, or any tracker your AI has a connector for.
- **Nothing leaves without your OK.** Passwords, tokens and payment fields are masked on the page. No telemetry.

> **Status: being built.** The first release covers web apps in Chromium browsers. Nothing is published yet.

## Try it

You need Node 24, pnpm, and Chrome, Edge or Chromium. For the AI, use Claude Code or Codex signed in on this computer, or
an API key.

```bash
pnpm install
pnpm build
node packages/hub/dist/exploroo.js setup
```

1. `setup` shows what it writes and asks first. `setup --remove` takes it back.
2. In the browser open `chrome://extensions`, switch on Developer mode, choose **Load unpacked** and pick
   `packages/extension/dist`.
3. Open the app you test and press the Exploroo icon. The browser asks once whether Exploroo may see that site.
4. Press **Start session**. Press **Start listening** (or **Alt+T** in the app) and talk, or type. Click things in the app to mark them.
   Exploroo answers aloud, and you can talk over it. Say "approve it", "approve everything", "dismiss it" or "next one" when a draft is open.

Issues go to a Markdown file until you choose a tracker: Settings, Add a tracker, and pick one that your Claude Code
already has. Voice needs one download of about 1 GB, offered in the panel: 672 MB to listen and 360 MB for a natural voice.
`node packages/hub/dist/exploroo.js doctor` checks everything and says how to fix it.

## Read more

[Requirements](docs/requirements.md) · [Architecture](docs/architecture.md) · [Design standards](docs/design/standards.md) ·
[Code standards](docs/standards.md) · [What was seen live](docs/verification.md) · [Decisions](docs/decisions/README.md)

## Work on it

```bash
pnpm install
pnpm check
```

`CLAUDE.md` explains the layout and the way of working, for people and for agents. Want to help? Start with
[CONTRIBUTING.md](CONTRIBUTING.md).

## Using it at work?

Exploroo is free, at work too. If you use it commercially, I would love to know where:
[tell me in a short issue](https://github.com/FHampl/exploroo/issues/new?template=used-at-work.yml). It is a request,
not a condition of the licence.

## Licence

[Apache 2.0](LICENSE).
