#!/usr/bin/env python3
"""PreToolUse (Bash): pnpm only, no AI attribution. An internal error never blocks work."""
import json
import re
import sys

START = r"(?:^|&&|\|\||[;|(\n])\s*(?:\w+=\S+\s+)*"
SHIP = START + r"(?:git\s+commit|gh\s+pr\s+(?:create|edit))\b"
RULES = [
    (re.compile(START + r"(?:npm|npx|yarn)\s"), "This repo uses pnpm. Fix: use `pnpm`, or `pnpm exec` for npx."),
]
ATTRIBUTION = re.compile(r"co-authored-by:[^\n]*(?:claude|anthropic|codex|grok)|generated with[^\n]*(?:claude|codex)", re.I)


def main():
    command = json.load(sys.stdin).get("tool_input", {}).get("command", "")
    bare = re.sub(r"<<-?\s*['\"]?(\w+)['\"]?[^\n]*\n.*?\n\s*\1\b", "", command, flags=re.S)
    problems = [message for pattern, message in RULES if pattern.search(bare)]
    if re.search(SHIP, bare) and ATTRIBUTION.search(command):
        problems.append("Commits and pull requests carry no AI attribution. Fix: delete that line.")
    if problems:
        print("\n".join(problems), file=sys.stderr)
    return 2 if problems else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(0)
