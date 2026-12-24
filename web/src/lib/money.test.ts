import { describe, expect, it } from "vitest";
import { formatMoney, minorToInput, moneyParts, parseMoney, parseQuantity } from "./money";

describe("parseMoney", () => {
  it.each([
    ["49,90", 4990],
    ["49.90", 4990],
    ["49", 4900],
    ["49,9", 4990],
    ["19.99", 1999],
    ["-15,50", -1550],
    ["\u221215,50", -1550],
    ["1 234,50", 123450],
    ["1\u00a0234,50", 123450],
    ["1,234.50", 123450],
    ["1.234,50", 123450],
    ["1,234,567", 123456700],
    ["49,-", 4900],
    ["0", 0],
  ])("reads %s", (text, expected) => expect(parseMoney(text)).toBe(expected));

  it.each(["", "-", "abc", "4,9,0", "49.999", "1,234", "--5", "12 Kč"])("rejects %j", (text) => expect(parseMoney(text)).toBeNull());

  it("round-trips through the input format", () => {
    for (const minor of [0, 5, -5, 1999, -123456]) expect(parseMoney(minorToInput(minor))).toBe(minor);
  });
});

it("formats minor units with the currency", () => {
  expect(formatMoney(123450, "EUR")).toBe("€1,234.50");
  expect(formatMoney(-1550, "CZK")).toMatch(/^-Kč\s?15\.50$/);
  expect(formatMoney(100, "??")).toBe("1.00");
  expect(moneyParts(123450, "EUR")).toEqual({ symbol: "€", whole: "1,234", fraction: "50" });
});

it("reads weighed quantities", () => {
  expect(parseQuantity("0,532")).toBe(0.532);
  expect(parseQuantity("0")).toBeNull();
});
