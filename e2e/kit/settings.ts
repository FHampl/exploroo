/** What every home of a test starts with. Built-in agents are replaced, so no test ever starts a real one. */
import type { Home, Json } from "./home.js";

export function baseSettings(home: Home): Json {
  const { robot } = home;
  const absent = { via: "agent", label: "Absent", command: "/nowhere/agent", args: [] };
  const second = { ...robot, label: "Second robot" };
  return {
    ai: "robot",
    ais: { robot, second, "claude-code": absent, codex: absent, grok: absent },
    destinations: { tracker: home.tracker() },
  };
}
