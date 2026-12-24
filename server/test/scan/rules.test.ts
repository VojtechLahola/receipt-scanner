import { parseReceipt } from "../../src/scan/parse.js";
import { describe, expect, it } from "vitest";
import { categorise } from "../../src/scan/categorise.js";
import { linesFromTsv, pickLanguages } from "../../src/scan/ocr.js";
import { validateReceipt } from "../../src/scan/validate.js";

describe("categorise", () => {
  it.each([
    ["Chléb konzumní", null, "groceries"],
    ["CHLEB KONZUMNI", null, "groceries"],
    ["Pivo světlé 0,5 l", null, "drinks"],
    ["Toaletní papír", null, "household"],
    ["Zubní pasta", null, "drugstore"],
    ["Steak", null, "other"],
    ["Neznámá věc", "Lékárna Na Náměstí", "health"],
    ["Coffee", "Corner Cafe", "restaurant"],
  ])("%s at %s is %s", (name, merchant, expected) => {
    expect(categorise(name, merchant)).toBe(expected);
  });
});

describe("validateReceipt", () => {
  const valid = {
    merchant: "Obchod", purchasedOn: "2026-01-02", currency: "CZK", total: 3000,
    items: [{ name: "Mléko", quantity: 1, amount: 3000, category: "groceries" as const }],
  };

  it("accepts consistent data", () => expect(validateReceipt(valid)).toEqual([]));
  it("reports a sum that does not match", () =>
    expect(validateReceipt({ ...valid, total: 3210 })).toEqual(["Items add up to 30.00, but the total says 32.10"]));
  it("reports missing fields", () =>
    expect(validateReceipt({ ...valid, merchant: " ", purchasedOn: null, total: null })).toHaveLength(3));
  it("reports a future date", () =>
    expect(validateReceipt({ ...valid, purchasedOn: "2999-01-01" })[0]).toContain("future"));
});

describe("pickLanguages", () => {
  it("drops languages that are not installed", () => expect(pickLanguages("ces+slk", ["ces", "eng"])).toBe("ces"));
  it("falls back to English", () => expect(pickLanguages("ces", ["osd", "eng"])).toBe("eng"));
  it("fails without any language", () => expect(() => pickLanguages("ces", ["osd"])).toThrow());
});

describe("linesFromTsv", () => {
  const word = (line: number, left: number, confidence: number, text: string) =>
    ["5", "1", "1", "1", line, "1", left, "0", "50", "20", confidence, text].join("\t");

  it("keeps column gaps and drops unreliable text", () => {
    const tsv = ["header", word(1, 0, 20, "EEAEE"), word(2, 0, 95, "Sýr"), word(2, 60, 95, "eidam"), word(2, 300, 90, "29,90"), word(2, 400, 10, "j")];
    expect(linesFromTsv(tsv.join("\n"))).toBe("Sýr eidam   29,90");
  });
});

describe("dates with a dot read as a comma", () => {
  it.each(["24, 12. 2026", "24.12,2026", "24, 12, 2026"])("reads %s", (date) => {
    expect(parseReceipt(`OBCHOD U LÍPY\n${date} 10:30\nChléb 39,90\nCELKEM 39,90`).purchasedOn).toBe("2026-12-24");
  });

  it("does not turn prices into a date", () => {
    expect(parseReceipt("OBCHOD U LÍPY\nChléb 12,11 20,26\nCELKEM 20,26").purchasedOn).toBeNull();
  });
});
