/** Proves that a typed or pasted address becomes one site, and that nothing wider can be typed. */
import { expect, test } from "vitest";
import { siteTyped } from "./site-address.js";

test.each([
  ["staging.example.com", "https://staging.example.com"],
  [" https://Shop.example/cart?id=7#top ", "https://shop.example"],
  ["http://intranet:8080/", "http://intranet:8080"],
  ["localhost:3000/orders", "http://localhost:3000"],
  ["app.localhost", "http://app.localhost"],
  ["127.0.0.1:5173", "http://127.0.0.1:5173"],
  ["[::1]:80", "http://[::1]"],
  ["localhost.example", "https://localhost.example"],
])("[SEC-1.c] %s is the site %s", (typed, site) => {
  expect(siteTyped(typed)).toBe(site);
});

test.each([
  "",
  "  ",
  "my shop",
  "*.example.com",
  "https://*/",
  "ftp://example.com",
  "file:///etc/hosts",
  "me@example.com",
])("[SEC-1.c] %j is no site", (typed) => {
  expect(siteTyped(typed)).toBeUndefined();
});
