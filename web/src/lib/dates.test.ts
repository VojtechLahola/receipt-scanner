import { afterEach, expect, it, vi } from "vitest";
import { formatDate, formatMonth, shiftMonth } from "./dates";

afterEach(() => { vi.unstubAllEnvs(); });

it.each(["America/Los_Angeles", "Pacific/Auckland"])("keeps plain dates on their own day in %s", (zone) => {
  vi.stubEnv("TZ", zone);
  expect(formatDate("2026-12-01")).toBe("1 Dec 2026");
  expect(formatMonth("2026-01")).toBe("January 2026");
});

it("moves across years", () => {
  expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
});
