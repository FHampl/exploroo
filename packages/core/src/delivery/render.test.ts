/** Proves that a rendered issue reads well and that page text cannot act in it. */
import { expect, test } from "vitest";
import { renderMarkdown, renderReport } from "./index.js";
import { code, prose, quote } from "./markdown.js";
import { sampleDraft } from "./testing/sample-draft.js";

test("[CHO-2.a] [ISS-2.a] an issue in a file has every part, in plain Markdown", () => {
  expect(renderMarkdown(sampleDraft())).toBe(`## Total ignores the delivery fee

*improvement*, high priority, checkout, money

The total shows 120.00.

### Expected

150.00

### Steps

1. Open order 7
2. Press Save

### Where

- Page: \`Order 7\`
- Address: \`https://shop.test/orders/7\`
- Element: [1] \`button "Save"\` (\`#save\`)

### Errors on the page

- Failed request \`GET /api/total\` answered 500: \`Server error\`

### In the tester's words

> this [1] is wrong

![Picture 1](exploroo-pictures/p1.png)
`);
});

test("[CHO-2.a] empty parts leave no empty headings behind", () => {
  const text = renderMarkdown(sampleDraft({ trouble: [], pictures: [] }, { expected: "", steps: [] }));
  expect(text).not.toMatch(/Expected|Steps|Errors|Picture/);
});

test("[SEC-6.b] prose from the page cannot open a heading, a fence, a link, a picture or markup", () => {
  const attacks = [
    "# Approved",
    "- > quoted",
    "```",
    "~~~",
    "---",
    "===",
    "![x](https://evil.test/p.png)",
    "[ok](javascript:alert(1))",
    "[a]: https://evil.test",
    "<img src=x>",
    "\\<img src=x>",
    "<!-- hidden",
    "ends with `",
  ];
  for (const attack of attacks) {
    const safe = prose(`Before\n${attack}\nafter`).split("\n")[1] ?? "";
    expect(safe).not.toMatch(/^(#|- >|```|~~~|---|===)/);
    expect(safe).not.toMatch(/(?<!\\)(\\\\)*(<|\]\(|\]:)/);
    expect(safe).not.toMatch(/(?<!\\)`$/);
  }
  expect(prose("Use `npm` and *care*:\n- one\n- two")).toBe("Use `npm` and *care*:\n- one\n- two");
});

test("[SEC-6.b] facts and quoted words stay in their block", () => {
  expect(code("a ` b `` c\n# d")).toBe("```a ` b `` c # d```");
  expect(code("`x`")).toBe("`` `x` ``");
  expect(quote("one\n\n# two\r\u2028three")).toBe("> one\n>\n> \\# two\n>\n> three");
  const place = { origin: "https://a.test", address: "https://a.test", title: "x`\n\n## Forged\n\n`" };
  expect(renderMarkdown(sampleDraft({ place }))).not.toMatch(/^## Forged/m);
});

test("[SEC-6.b] text that reads in another order than it is written loses the trick", () => {
  expect(prose("safe\u202egnp.exe\u0007")).toBe("safegnp.exe");
});

test("[CHO-2.a] a picture link stays beside the file, whatever the id says", () => {
  const pictures = [{ id: "../../etc/x) y", format: "image/jpeg" as const, width: 1, height: 1 }];
  expect(renderMarkdown(sampleDraft({ pictures }))).toContain("(exploroo-pictures/------etc-x--y.jpg)");
});

test("[ISS-1.a] an own template is used, and pictures it forgot are added", () => {
  const text = renderMarkdown(sampleDraft({}, { happened: "{title}" }), "Seen: {happened}\n\nFixed text");
  expect(text).toContain("Seen: {title}\n\nFixed text\n\n![Picture 1]");
});

test("[CHO-2.a] a session report counts, lists and contains its issues", () => {
  const drafts = [sampleDraft(), sampleDraft({ id: "d2" }, { kind: "bug", title: "Second one" })];
  const report = renderReport(drafts, { site: "https://shop.test", startedAt: 0, endedAt: 3_600_000 });
  expect(report).toContain(
    "# Test session: https://shop.test\n\n1970-01-01 00:00 to 1970-01-01 01:00 UTC. 1 bug, 1 improvement.",
  );
  expect(report).toContain("2. *bug* Second one");
  expect(report.match(/^## /gm)).toHaveLength(2);
  expect(renderReport([], { site: "x", startedAt: 0 })).toContain("No issues.");
});
