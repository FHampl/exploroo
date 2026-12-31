/** Tells if a name leads into a private network, by the addresses that the connection would use. */
import { type LookupAddress, lookup } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Refusal } from "./refusal.js";

const inside = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  inside.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 127],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  inside.addSubnet(net, bits, "ipv6");

export const isInsideNetwork = (ip: string): boolean => inside.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

export const leadsInside = () =>
  new Refusal("The address for the picture leads into a private network, so nothing was sent.");

/** The connection itself uses the address that was checked, so a name cannot change its mind in between. */
export const publicOnly: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, found: LookupAddress[]) => {
    const [first] = found ?? [];
    if (error || !first) return done(error ?? leadsInside(), "", 0);
    if (found.some(({ address }) => isInsideNetwork(address))) return done(leadsInside(), "", 0);
    if (options.all) done(null, found);
    else done(null, first.address, first.family);
  });
};
