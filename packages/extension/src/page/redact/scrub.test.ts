/** Tests for what counts as a secret in a text, and for what must stay readable in a bug report. */
import { afterEach, describe, expect, test } from "vitest";
import { hideAlso, ownPattern, safeText, scrub } from "./scrub.js";

afterEach(() => hideAlso([]));

describe("secrets", () => {
  test("[SEC-5.a] keys, tokens, cards and accounts are hidden wherever they stand", () => {
    const secrets = [
      "sk_live_4eC39HqLyjWDarjtT1zdp7dc",
      "ghp_16C7e42F292c6912E7710c838347Ae178B4a",
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.dozjgNryP4J3jVmNHl0w5N",
      "4111 1111 1111 1111",
      "5500-0000-0000-0004",
      "CZ65 0800 0000 1920 0014 5399",
      "q7Zk2LmP9xT4vB8nR3wY",
      "3f9a8c1b7e2d4f6a9b0c5d8e7f1a2b3c",
    ];
    for (const secret of secrets) expect(scrub(`before ${secret} after`)).toBe("before [masked] after");
  });

  test("[SEC-5.a] what follows a telling word is hidden, the word stays", () => {
    expect(scrub("API key: hunter2")).toBe("API key: [masked]");
    expect(scrub("Your PIN 1234 is ready")).toBe("Your PIN [masked] is ready");
    expect(scrub("password=letmein&x")).toBe("password=[masked]");
    expect(scrub("Bearer abc.def-123456")).toBe("[masked]");
    expect(scrub("GET /pay?token=abc&page=2 failed")).not.toContain("abc");
  });

  test("[CTX-1.b] ordinary words, numbers, selectors and record ids stay", () => {
    const plain = [
      "Order total 1,284.00",
      "Reset password",
      "Password must be at least long enough",
      "Order 2024-000123 of 12 March 2026",
      "order-summary-total-row-2",
      "customerOrderSummaryTable",
      "internationalization of everything",
      "9f1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9",
      "/assets/orders/new-order-form/index.js",
    ];
    for (const text of plain) expect(scrub(text)).toBe(text);
  });
});

describe("the person's own strings", () => {
  test("[SEC-5.a] a star stands for a run without a space", () => {
    hideAlso(["Acme*", "*@secret.test", "a.b"]);
    expect(scrub("for ACME-Holding today")).toBe("for [masked] today");
    expect(scrub("write to jo@secret.test now")).toBe("write to [masked] now");
    expect(scrub("axb a.b")).toBe("axb [masked]");
  });

  test("[SEC-5.a] a pattern that would hide everything is ignored", () => {
    expect(ownPattern(["*", " ", "a"])).toBeUndefined();
  });

  test("[SPD-1.b] many stars on a hostile text do not hang the page", () => {
    hideAlso(["a*a*a*a*a*a*b"]);
    const started = performance.now();
    scrub("a".repeat(6000));
    expect(performance.now() - started).toBeLessThan(500);
  });
});

test("[SEC-6.a] a hostile message of the longest size is looked through quickly", () => {
  const parts = [
    "-----BEGIN A",
    "eyJaaaaaa.",
    "token ",
    "1 2 3 4 ",
    "password=",
    "AA11",
    "aB3/",
    "?a=",
    "sk_",
  ];
  for (const part of parts) {
    const started = performance.now();
    scrub(part.repeat(Math.floor(6000 / part.length)));
    expect(performance.now() - started, part).toBeLessThan(200);
  }
});

test("[CTX-1.b] a text is cut to its limit after hiding, never before", () => {
  const text = `${"word ".repeat(6)}sk_live_4eC39HqLyjWDarjtT1zdp7dc`;
  expect(safeText(text, 40)).toBe("word word word word word word [masked]");
  expect(safeText("a  b\n c", 10)).toBe("a b c");
  expect(safeText("abcdefghij", 5)).toBe("abcd…");
});
