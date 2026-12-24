/**
 * Draws the sample receipts (invented shops, invented and deliberately invalid tax IDs).
 * Run from the repository root:  node samples/generate.mjs
 */
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WIDTH = 42; // characters per line, like a real thermal printer
const FONT_SIZE = 26;
const LINE_HEIGHT = 36;
const MARGIN = 40;

const center = (text) => " ".repeat(Math.max(0, Math.floor((WIDTH - text.length) / 2))) + text;
const row = (left, right) => left + " ".repeat(Math.max(1, WIDTH - left.length - right.length)) + right;
const RULE = "-".repeat(WIDTH);

const receipts = [
  {
    file: "groceries-cz.png",
    lines: [
      center("POTRAVINY U JAVORU"),
      center("Javorová 12, 760 01 Zlín"),
      center("IČO: 12345678  DIČ: CZ12345678"),
      RULE,
      row("Datum: 18.12.2026", "Čas: 16:42"),
      row("Účtenka č. 004217", "Pokladna 2"),
      RULE,
      row("Chléb konzumní", "39,90 B"),
      row("Mléko polotučné 1,5% 1l", "49,80 B"),
      "   2 ks x 24,90",
      "Banány",
      row("   0,452 kg x 39,90 Kč/kg", "18,03 B"),
      row("Máslo 250 g", "54,90 B"),
      row("   SLEVA", "-10,00 B"),
      row("Sýr eidam 30% 100 g", "29,90 B"),
      row("Pivo světlé 0,5 l", "119,40 A"),
      "   6 ks x 19,90",
      row("Toaletní papír 8 rolí", "89,90 A"),
      RULE,
      row("CELKEM", "391,83 Kč"),
      row("Zaokrouhlení", "0,17 Kč"),
      row("K ÚHRADĚ", "392,00 Kč"),
      row("HOTOVOST", "500,00 Kč"),
      row("VRÁCENO", "108,00 Kč"),
      RULE,
      "Sazba DPH      Základ      DPH     Celkem",
      "A 21 %         172,98    36,32     209,30",
      "B 12 %         162,97    19,56     182,53",
      "",
      center("Děkujeme za nákup"),
    ],
  },
  {
    file: "drugstore-cz-photo.png",
    photo: { angle: 1.8, blur: 0.7, noise: 14 },
    lines: [
      center("DROGERIE FIALKA"),
      center("Lipové náměstí 7, 602 00 Brno"),
      center("IČO: 00012345"),
      RULE,
      row("12. 11. 2026  09:15", "Doklad 88123"),
      RULE,
      row("Šampon kopřivový", "79,90 A"),
      row("Zubní pasta 2 ks x 49,90", "99,80 A"),
      row("Fén na vlasy", "1 149,00 A"),
      row("SLEVA 20 %", "-15,98 A"),
      row("Mýdlo levandulové", "24,50 A"),
      RULE,
      row("CELKEM K ÚHRADĚ", "1 337,22 Kč"),
      row("PLATBA KARTOU", "1 337,22 Kč"),
      RULE,
      "DPH 21 %   základ 1 105,14   daň 232,08",
      center("Zboží lze vrátit do 14 dnů"),
    ],
  },
  {
    file: "cafe-en.png",
    lines: [
      center("THE COPPER KETTLE"),
      center("4 Harbour Lane, Dublin"),
      center("VAT No: IE0000000X"),
      RULE,
      row("Date: 05/12/2026", "Table 6"),
      RULE,
      row("2 Cappuccino", "7.60"),
      row("1 Avocado toast", "9.50"),
      row("1 Tomato soup", "6.90"),
      row("3 Lemonade", "11.70"),
      RULE,
      row("Subtotal", "35.70"),
      row("Discount 10%", "-3.57"),
      row("TOTAL", "€32.13"),
      row("Card", "€32.13"),
      RULE,
      "VAT 13.5%  net 28.31  tax 3.82",
      center("Thank you, see you soon!"),
    ],
  },
];

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** `photo` imitates a phone picture: grey paper, faded ink, rotation, blur and noise. */
export async function drawReceipt({ lines, photo }) {
  const width = Math.round(WIDTH * FONT_SIZE * 0.602) + 2 * MARGIN;
  const height = lines.length * LINE_HEIGHT + 2 * MARGIN;
  const paper = photo ? "#d6d3cb" : "#ffffff";
  const ink = photo ? "#5c5a57" : "#1a1a1a";
  const text = lines
    .map((line, i) => `<text x="${MARGIN}" y="${MARGIN + (i + 0.75) * LINE_HEIGHT}" xml:space="preserve">${escapeXml(line)}</text>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="${paper}"/>
    <g font-family="DejaVu Sans Mono, Liberation Mono, monospace" font-size="${FONT_SIZE}" fill="${ink}">${text}</g></svg>`;

  if (!photo) return sharp(Buffer.from(svg)).png().toBuffer();

  const { data, info } = await sharp(Buffer.from(svg))
    .rotate(photo.angle, { background: "#8f8a80" })
    .blur(photo.blur)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // A small fixed-seed random generator, so every run draws the same picture.
  let seed = 42;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < data.length; i += info.channels) {
    const noise = (random() - 0.5) * 2 * photo.noise;
    for (let c = 0; c < info.channels; c++) data[i + c] = Math.max(0, Math.min(255, data[i + c] + noise));
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toBuffer();
}

export { receipts };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const receipt of receipts) {
    const path = fileURLToPath(new URL(receipt.file, import.meta.url));
    await sharp(await drawReceipt(receipt)).toFile(path);
    console.log(`wrote ${path}`);
  }
}
