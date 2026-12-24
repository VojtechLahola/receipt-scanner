import { describe, expect, it } from "vitest";
import { parseReceipt } from "../../src/scan/parse.js";

const short = (text: string) => parseReceipt(text).items.map((item) => [item.name, item.quantity, item.amount]);
const withItems = (lines: string) => `Obchod Test\n${lines}\nCELKEM 1,00 Kč`;

describe("parseReceipt on whole receipts", () => {
  it("reads a Czech receipt with DPH table, rounding and payment", () => {
    const receipt = parseReceipt(`
      Večerka Na Rohu s.r.o.
      Dlouhá 5, 110 00 Praha
      IČO: 12345678   DIČ: CZ12345678
      Účtenka č. 15  24.12.2026 10:21
      Rohlík tukový            14,50 A
        5 ks x 2,90
      Jablka
        1,250 kg x 32,00 Kč/kg   40,00 A
      Káva mletá              129,90 A
      Sleva                   -20,00 A
      Mezisoučet              164,40
      Celkem                  164,40 Kč
      Zaokrouhlení             -0,40
      K úhradě                164,00 Kč
      Hotovost                200,00
      Vráceno                  36,00
      Sazba  Základ  DPH  Celkem
      12%    146,79  17,61  164,40
      Celkem 146,79  17,61  164,40`);
    expect(receipt).toMatchObject({
      merchant: "Večerka Na Rohu s.r.o", purchasedOn: "2026-12-24", currency: "CZK", total: 16400, notes: [],
    });
    expect(receipt.items).toEqual([
      { name: "Rohlík tukový", quantity: 5, amount: 1450 },
      { name: "Jablka", quantity: 1.25, amount: 4000 },
      { name: "Káva mletá", quantity: 1, amount: 12990 },
      { name: "Sleva", quantity: 1, amount: -2000 },
      { name: "Zaokrouhlení", quantity: 1, amount: -40 },
    ]);
  });

  it("survives noisy OCR", () => {
    const receipt = parseReceipt(`
      PEKARNA U MLYNA
      DATUM 03.l1.2O26
      Chleb kminovy   42,9O B
      Kolac tvarohovy   2 ks x l9,50   39 ,00 B
      Vanocka   1O9, 00 B
      CELKEN   19O,9O Kc
      HOTOVOST 200,00`);
    expect(receipt).toMatchObject({ merchant: "PEKARNA U MLYNA", purchasedOn: "2026-11-03", total: 19090 });
    expect(receipt.items.map((item) => [item.quantity, item.amount])).toEqual([[1, 4290], [2, 3900], [1, 10900]]);
  });

  it("reads an English EUR receipt", () => {
    const receipt = parseReceipt(`
      Green Door Deli
      14 Market Street
      7 Mar 2026
      Sourdough bread      €4.20
      2 x Olive oil        €17.00
      Cashew nuts          €3.10
      Discount             -€1.00
      Total                €23.30
      Cash                 €25.00
      Change               €1.70`);
    expect(receipt).toMatchObject({ merchant: "Green Door Deli", purchasedOn: "2026-03-07", currency: "EUR", total: 2330 });
    expect(receipt.items.map((item) => [item.name, item.quantity, item.amount])).toEqual([
      ["Sourdough bread", 1, 420], ["Olive oil", 2, 1700], ["Cashew nuts", 1, 310], ["Discount", 1, -100],
    ]);
  });

  it("adds sales tax as an item only when the total needs it", () => {
    expect(short("Shop\nMug 10.00\nTax 0.80\nTotal $10.80")).toEqual([["Mug", 1, 1000], ["Tax", 1, 80]]);
    expect(short("Shop\nMug 10.00\nTotal $10.00\nTax 0.80")).toEqual([["Mug", 1, 1000]]);
  });

  it("returns nulls instead of guessing", () => {
    expect(parseReceipt("Mléko 24,90\nKARTA 24,90")).toMatchObject({ total: null, purchasedOn: null, merchant: null });
    expect(parseReceipt("")).toMatchObject({ total: null, items: [] });
  });
});

describe("items", () => {
  it.each([
    ["quantity below the item", "Mléko 49,80 B\n2 ks x 24,90", [["Mléko", 2, 4980]]],
    ["quantity with total below the name", "Mléko\n2 ks x 24,90 49,80 B", [["Mléko", 2, 4980]]],
    ["quantity without total below the name", "Mléko\n2 ks x 24,90", [["Mléko", 2, 4980]]],
    ["quantity columns", "Rohlík 5 2,90 14,50 A", [["Rohlík", 5, 1450]]],
    ["quantity with a unit but no x", "Máslo 2 ks 54,90 109,80", [["Máslo", 2, 10980]]],
    ["weight on the same line", "Sýr 0,215 kg x 199,00 Kč/kg 42,79 B", [["Sýr", 0.215, 4279]]],
    ["volume without a space", "2x Pivo 0,5l 118,00", [["Pivo 0,5l", 2, 11800]]],
    ["thousands", "Fén 1 149,00 A", [["Fén", 1, 114900]]],
    ["whole crowns", "Polévka 45 Kč\nPivo 52,-", [["Polévka", 1, 4500], ["Pivo", 1, 5200]]],
    ["trailing minus", "Kupon 10,00-", [["Kupon", 1, -1000]]],
    ["discount whose minus got lost", "SLEVA 20 % 10,00", [["SLEVA 20 %", 1, -1000]]],
    ["volume in the name", "Víno 0,75 l 129,00", [["Víno 0,75 l", 1, 12900]]],
    ["bare number that is part of the name", "7 zrn chléb 39,90\nMléko 20,00", [["7 zrn chléb", 1, 3990], ["Mléko", 1, 2000]]],
  ])("reads %s", (_name, lines, expected) => {
    expect(short(withItems(lines))).toEqual(expected);
  });
});

describe("total", () => {
  it.each([
    ["CELKEM 1 249,00 Kč", 124900],
    ["C E L K E M 312,00", 31200],
    ["CELKEM: 3 12,00 Kč", 31200],
    ["K UHRADE 312 Kč", 31200],
    ["CELKEM\n312,00 Kč", 31200],
    ["T0TAL 12.50", 1250],
    ["TOTAL $1,249.00", 124900],
    ["Celkem položek 3\nCelkem DPH 12,00", null],
    ["Subtotal 10.00", null],
  ])("%s", (text, expected) => {
    expect(parseReceipt(`Obchod\n${text}`).total).toBe(expected);
  });

  it("reports totals that disagree", () => {
    const receipt = parseReceipt("Obchod\nCELKEM 100,00\nCELKEM 700,00");
    expect(receipt.total).toBe(70000);
    expect(receipt.notes).toHaveLength(1);
  });
});

describe("date", () => {
  it.each([
    ["24.12.2026", "2026-12-24"],
    ["4. 2. 2026", "2026-02-04"],
    ["24.12.26 10:15", "2026-12-24"],
    ["2026-12-24T10:00", "2026-12-24"],
    ["12/24/2026", "2026-12-24"],
    ["31.02.2026", null],
    ["Záruka do 24.12.2028", null],
  ])("%s", (text, expected) => {
    expect(parseReceipt(text).purchasedOn).toBe(expected);
  });
});
