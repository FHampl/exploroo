/** What may be opened on the person's computer. */
import { expect, test } from "vitest";
import { checkedFile } from "./open-file.js";

test("[ISS-5.b] only a full path to a text file is opened", () => {
  expect(checkedFile("/home/me/exploroo-issues.md")).toBe("/home/me/exploroo-issues.md");
  for (const path of ["issues.md", "/tmp/run.command", "/Applications/Calculator.app", "https://x.test/a.md"])
    expect(() => checkedFile(path), path).toThrow("Only a Markdown or text file");
});
