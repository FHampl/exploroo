/** Proves that secrets are hidden and that what a bug report needs is not. */
import { expect, test } from "vitest";
import { mask } from "./mask.js";
import { seeded } from "./testing/samples.js";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const random = seeded(42);
const token = (length: number, from = ALPHABET) =>
  Array.from({ length }, () => from.charAt(random(from.length))).join("");

test("[SEC-5.c] generated keys of every known shape are hidden in the middle of a sentence", () => {
  for (let run = 0; run < 100; run++) {
    const secrets = [
      `sk-${token(40)}`,
      `sk-ant-api03-${token(40)}`,
      `ghp_${token(36)}`,
      `AKIA${token(16, "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")}`,
      `eyJ${token(20)}.eyJ${token(40)}.${token(43)}`,
      token(48),
      token(64, "0123456789abcdef"),
    ];
    for (const secret of secrets) expect(mask(`Got ${secret} back`)).toBe("Got [masked] back");
  }
});

test.each([
  ["password=hunter2 now", "password=[masked] now"],
  ['{"password":"two words","id":7}', '{"password":[masked],"id":7}'],
  ['"{\\"apiKey\\":\\"abc\\"}"', '"{\\"apiKey\\":[masked]}"'],
  ["user_password: correcthorse", "user_password: [masked]"],
  ["Authorization: Bearer abc.def", "Authorization: [masked]"],
  ["sent Bearer a1b2c3d4e5", "sent Bearer [masked]"],
  ["Cookie: sid=1; theme=dark", "Cookie: [masked]"],
  ["GET https://a.test/x?id=5&q=jan#t=9 failed", "GET https://a.test/x?id=…&q=…#t=… failed"],
  ["postgres://me:pw@db/x", "postgres://[masked]@db/x"],
  ["-----BEGIN RSA PRIVATE KEY-----\nabc", "[masked]"],
])("[SEC-5.c] %s", (text, safe) => {
  expect(mask(text)).toBe(safe);
  expect(mask(safe)).toBe(safe);
});

test("[SEC-5.c] cards are hidden however they are grouped, also beside other numbers", () => {
  for (const card of [
    "4111111111111111",
    "4111 1111 1111 1111",
    "5555-5555-5555-4444",
    "3782 822463 10005",
  ]) {
    expect(mask(`Paid with ${card}.`)).toBe("Paid with [masked].");
  }
  expect(mask("4111 1111 1111 1111 12/26")).toBe("[masked] 12/26");
  expect(mask("2026 4111 1111 1111 1111")).toBe("2026 [masked]");
});

test.each([
  "Total 1,234.50 differs from 1,264.50 by 30.00",
  "Order ORD-2026-12-24-000123-EU-WEST-1 and 4111111111111112",
  "at 1766570400000, 0.4111111111111111",
  "id 550e8400-e29b-41d4-a716-446655440000 and 507f1f77bcf86cd799439011",
  '[data-testid="row-550e8400-e29b-41d4-a716-446655440000"] > td:nth-child(2)',
  "Password: required. The token is missing. max_tokens=500",
  "form.password:nth-child(2) > input[name=password]:focus",
  "main > section.OrderSummary_totalRow__3xK9a > div:nth-of-type(3) > span",
  "/api/v2/customers/12345/Orders/67890/LineItems/recalculate",
  "TypeError: Cannot read properties of undefined (reading 'calculateTotalWithDelivery')",
  "Příliš žluťoučký kůň, 価格は3000円",
])("a bug report keeps: %s", (text) => {
  expect(mask(text)).toBe(text);
});

test("[SEC-5.c] the person's own strings are hidden in any case, with * for a run of characters", () => {
  expect(mask("Mail Jan@Acme.com or ACME corp", ["*@acme.com", "acme corp"])).toBe(
    "Mail [masked] or [masked]",
  );
  expect(mask("case KL-2231-x, KL-9", ["kl-*"])).toBe("case [masked] [masked]");
  expect(mask("a.b+c aXb+c", ["a.b+c"])).toBe("[masked] aXb+c");
  expect(mask("nothing here", ["*", "", " ", "e"])).toBe("nothing here");
  expect(mask("the mask", ["mask", "masked"])).toBe("the [masked]");
});

test("hostile text cannot make masking run away", () => {
  const long = [
    "a",
    "a1",
    "password=",
    'password="',
    "eyJ",
    "4111 ",
    "a=b;",
    "?a",
    "-----BEGIN ",
    "cookie: a=",
  ];
  const started = performance.now();
  for (const part of long) mask(part.repeat(20_000 / part.length), ["a*a*a*a*b", "*a*1*x"]);
  expect(performance.now() - started).toBeLessThan(4000);
});
