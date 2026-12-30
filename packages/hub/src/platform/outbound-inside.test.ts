/** A file goes to a public address or to nowhere, whatever the name says and whatever it resolves to. */
import { expect, test, vi } from "vitest";
import { isInsideNetwork, publicOnly, putFile } from "./index.js";

const found = vi.hoisted(() => ({ addresses: [] as { address: string; family: number }[] }));
vi.mock("node:dns", async (original) => ({
  ...(await original<typeof import("node:dns")>()),
  lookup: (_host: string, _options: object, done: (error: null, all: object[]) => void) =>
    done(null, found.addresses),
}));

const v4 = (address: string) => ({ address, family: 4 });
const resolve = (all: boolean) =>
  new Promise((done) =>
    publicOnly("files.test", { all }, (error, address) => done(error ? error.message : address)),
  );
const put = (address: string) =>
  putFile({ address, headers: {}, bytes: Buffer.from("x"), signal: AbortSignal.timeout(2000) });

test("[SEC-3.c] every kind of private address counts as inside, also in the clothes of IPv6", () => {
  const inside = [
    "127.0.0.1",
    "10.1.2.3",
    "172.31.0.1",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
  ];
  const inside6 = ["::1", "::", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:7f00:1"];
  for (const ip of [...inside, ...inside6]) expect([ip, isInsideNetwork(ip)]).toEqual([ip, true]);
  for (const ip of ["1.1.1.1", "172.32.0.1", "2606:4700::1111", "::ffff:1.1.1.1"])
    expect([ip, isInsideNetwork(ip)]).toEqual([ip, false]);
});

test("[SEC-3.c] a public name that leads inside is refused, also when only one of its addresses does", async () => {
  found.addresses = [v4("1.1.1.1"), v4("10.0.0.1")];
  for (const all of [true, false]) expect(await resolve(all)).toContain("private network");
  await expect(put("https://files.test/1")).rejects.toThrow("private network");
  found.addresses = [v4("1.1.1.1")];
  expect(await resolve(false)).toBe("1.1.1.1");
  expect(await resolve(true)).toEqual([v4("1.1.1.1")]);
});

test("[SEC-3.c] a plain address elsewhere and a bare number are refused before anything opens", async () => {
  expect(() => put("http://files.test/1")).toThrow("not a secure one");
  expect(() => put("https://10.0.0.1/1")).toThrow("private network");
  expect(() => put("https://[::ffff:10.0.0.1]/1")).toThrow("private network");
});
