#!/usr/bin/env python3
"""PostToolUse (Edit|Write): checks the edited file against the standards. An internal error never blocks work."""
import json
import os
import subprocess
import sys


def main():
    path = json.load(sys.stdin).get("tool_input", {}).get("file_path", "")
    root = os.environ.get("CLAUDE_PROJECT_DIR", ".")
    if not os.path.realpath(path).startswith(os.path.realpath(root)):
        return 0
    result = subprocess.run(["node", f"{root}/scripts/standards.mjs", path], capture_output=True, text=True, timeout=20)
    if result.returncode == 1:
        print(result.stderr, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(0)
