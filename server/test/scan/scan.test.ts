import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { scanReceipt } from "../../src/scan/index.js";

const languages = spawnSync("tesseract", ["--list-langs"], { encoding: "utf8" }).stdout ?? "";
const canReadCzech = /^ces$/m.test(languages) && /^eng$/m.test(languages);
const scanSample = async (file: string) =>
  scanReceipt(await readFile(new URL(`../../../samples/${file}`, import.meta.url)));

describe.skipIf(!canReadCzech)("scanReceipt on the sample images", { timeout: 60_000 }, () => {
  it("reads the grocery receipt", async () => {
    const receipt = await scanSample("groceries-cz.png");
    expect(receipt).toMatchObject({
      merchant: "POTRAVINY U JAVORU", purchasedOn: "2026-12-18", currency: "CZK", total: 39200, warnings: [],
    });
    expect(receipt.items.map((item) => item.amount)).toEqual([3990, 4980, 1803, 5490, -1000, 2990, 11940, 8990, 17]);
    expect(receipt.items.map((item) => item.quantity)).toEqual([1, 2, 0.452, 1, 1, 1, 6, 1, 1]);
  });

  it("reads the rotated, noisy drugstore receipt", async () => {
    const receipt = await scanSample("drugstore-cz-photo.png");
    expect(receipt).toMatchObject({
      merchant: "DROGERIE FIALKA", purchasedOn: "2026-11-12", currency: "CZK", total: 133722, warnings: [],
    });
    expect(receipt.items.map((item) => item.amount)).toEqual([7990, 9980, 114900, -1598, 2450]);
  });

  it("reads the English receipt", async () => {
    const receipt = await scanSample("cafe-en.png");
    expect(receipt).toMatchObject({
      merchant: "THE COPPER KETTLE", purchasedOn: "2026-12-05", currency: "EUR", total: 3213, warnings: [],
    });
    expect(receipt.items.map((item) => [item.name, item.quantity])).toEqual([
      ["Cappuccino", 2], ["Avocado toast", 1], ["Tomato soup", 1], ["Lemonade", 3], ["Discount 10%", 1],
    ]);
  });

  it("straightens a tilted photo and follows its EXIF orientation", async () => {
    const sample = await readFile(new URL("../../../samples/groceries-cz.png", import.meta.url));
    const tilted = await sharp(sample).rotate(6, { background: "white" }).toBuffer();
    // Stored lying on its side, with the EXIF flag "turn 90 degrees clockwise to view".
    const photo = await sharp(tilted).rotate(-90).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect((await scanReceipt(photo)).total).toBe(39200);
  });

  it("reports an image without text", async () => {
    const blank = await sharp({ create: { width: 400, height: 400, channels: 3, background: "white" } }).png().toBuffer();
    await expect(scanReceipt(blank)).rejects.toMatchObject({ code: "NO_TEXT" });
  });
});

it("rejects a file that is not an image", async () => {
  await expect(scanReceipt(Buffer.from("not an image"))).rejects.toMatchObject({ code: "UNREADABLE_IMAGE" });
});
