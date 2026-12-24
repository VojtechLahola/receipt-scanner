import sharp from "sharp";
import { ScanError } from "./errors.js";

/** Refuse to decode anything larger, so a tiny file cannot unpack into gigabytes of pixels. */
const MAX_PIXELS = 60_000_000;

/**
 * Tesseract reads best when capital letters are roughly 20-40 px tall. A receipt has about
 * 40 characters per line, so an image 1600 px wide lands in that range.
 */
const MIN_WIDTH = 1600;
const MAX_WIDTH = 2400;
const MAX_ENLARGEMENT = 3;
const MAX_HEIGHT = 10_000;

/** Turns a photo into a clean, straight, greyscale PNG for Tesseract. */
export async function preprocess(image: Buffer): Promise<Buffer> {
  try {
    const { autoOrient } = await sharp(image, { limitInputPixels: MAX_PIXELS }).metadata();
    const upright = await sharp(image, { limitInputPixels: MAX_PIXELS })
      .rotate() // without an angle: follow the EXIF orientation written by phones
      .flatten({ background: "#ffffff" })
      .greyscale()
      .resize({ width: targetWidth(autoOrient.width), height: MAX_HEIGHT, fit: "inside" })
      .png({ compressionLevel: 1 })
      .toBuffer();

    const tilt = await measureTilt(upright);
    const straight = Math.abs(tilt) < 0.5 ? upright : await rotate(upright, -tilt);
    return await cleanUp(straight);
  } catch (cause) {
    throw new ScanError("UNREADABLE_IMAGE", "The file could not be read as an image.", { cause });
  }
}

/** Fills the new corners with the average brightness: pure white or black would skew the contrast. */
async function rotate(image: Buffer, angle: number): Promise<Buffer> {
  const { channels } = await sharp(image).stats();
  const grey = Math.round(channels[0]!.mean);
  return sharp(image).rotate(angle, { background: { r: grey, g: grey, b: grey } }).toBuffer();
}

/** The median removes camera noise first; sharpening alone would make the noise stronger. */
function cleanUp(image: Buffer): Promise<Buffer> {
  return sharp(image)
    .median(5)
    .normalise() // stretch the contrast of faded paper
    .sharpen({ sigma: 1 })
    .png({ compressionLevel: 1 })
    .toBuffer();
}

const MAX_TILT = 8;

/**
 * Finds how many degrees (clockwise) the text lines are tilted. For each candidate angle we
 * average the brightness along lines tilted by that angle. At the right angle these lines run
 * either through text or between it, so neighbouring averages differ the most.
 */
async function measureTilt(image: Buffer): Promise<number> {
  const { data, info } = await sharp(image)
    .resize({ width: 500 })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let best = { angle: 0, score: -1 };
  for (let angle = -MAX_TILT; angle <= MAX_TILT; angle += 0.5) {
    const slope = Math.tan((angle * Math.PI) / 180);
    const sums = new Float64Array(info.height);
    const counts = new Float64Array(info.height);
    for (let x = 0; x < info.width; x += 2) {
      const shift = Math.round((x - info.width / 2) * slope);
      for (let y = Math.max(0, -shift); y < Math.min(info.height, info.height - shift); y++) {
        sums[y]! += data[(y + shift) * info.width + x]!;
        counts[y]! += 1;
      }
    }
    let score = 0;
    for (let y = 1; y < info.height; y++) {
      if (counts[y]! === 0 || counts[y - 1]! === 0) continue;
      score += (sums[y]! / counts[y]! - sums[y - 1]! / counts[y - 1]!) ** 2;
    }
    if (score > best.score) best = { angle, score };
  }
  return best.angle;
}

function targetWidth(width: number): number {
  if (width > MAX_WIDTH) return MAX_WIDTH;
  if (width < MIN_WIDTH) return Math.min(MIN_WIDTH, width * MAX_ENLARGEMENT);
  return width;
}
