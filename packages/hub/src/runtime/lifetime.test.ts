/** Proves when the hub ends, and that it never ends while an issue is on its way. */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Lifetime } from "./lifetime.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function start(facts: { isOn?: boolean; isDelivering?: boolean } = {}) {
  const end = vi.fn();
  const lifetime = new Lifetime({
    isSessionOn: () => facts.isOn ?? false,
    isDelivering: () => facts.isDelivering ?? false,
    end,
  });
  return { end, lifetime };
}

test("SPD-3.d: it ends 4 s after the last connection, and one that comes back stops that", () => {
  const { end, lifetime } = start();
  lifetime.connections(2);
  lifetime.connections(1);
  vi.advanceTimersByTime(60_000);
  lifetime.connections(0);
  vi.advanceTimersByTime(3900);
  lifetime.connections(1);
  vi.advanceTimersByTime(60_000);
  expect(end).not.toHaveBeenCalled();
  lifetime.connections(0);
  vi.advanceTimersByTime(4000);
  expect(end).toHaveBeenCalledTimes(1);
});

test("SPD-3.c: with a session on, a stopped worker has 30 s to come back", () => {
  const { end, lifetime } = start({ isOn: true });
  lifetime.connections(1);
  lifetime.connections(0);
  vi.advanceTimersByTime(29_900);
  expect(end).not.toHaveBeenCalled();
  vi.advanceTimersByTime(100);
  expect(end).toHaveBeenCalled();
});

test("ISS-5.d: it waits for the answer to an issue that is on its way, but not for ever", () => {
  const facts = { isDelivering: true };
  const { end, lifetime } = start(facts);
  lifetime.connections(0);
  vi.advanceTimersByTime(20_000);
  expect(end).not.toHaveBeenCalled();
  facts.isDelivering = false;
  vi.advanceTimersByTime(500);
  expect(end).toHaveBeenCalled();
  const other = start({ isDelivering: true });
  other.lifetime.connections(0);
  vi.advanceTimersByTime(155_000);
  expect(other.end).toHaveBeenCalled();
});

test("SPD-3.d: a hub nobody comes to ends too", () => {
  const { end } = start();
  vi.advanceTimersByTime(15_000);
  expect(end).toHaveBeenCalled();
});

test("SPD-5.c: it makes room for a newer one at once, but never while an issue is on its way", () => {
  const facts = { isOn: true, isDelivering: true };
  const { end, lifetime } = start(facts);
  lifetime.connections(1);
  lifetime.leave();
  lifetime.connections(2);
  vi.advanceTimersByTime(10_000);
  expect(end).not.toHaveBeenCalled();
  facts.isDelivering = false;
  vi.advanceTimersByTime(500);
  expect(end).toHaveBeenCalledTimes(1);
});
