import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { HttpError } from "./errors.js";

const ALLOWED_FORMATS = ["jpeg", "png", "webp"];
const MAX_PIXELS = 60_000_000; // a small file can still decompress to a huge image
const MAX_SIDE = 2000;

/** Checks the uploaded bytes and returns a clean JPEG: upright, smaller and without metadata such as GPS. */
export async function toStoredJpeg(upload: Buffer): Promise<Buffer> {
  // The browser's Content-Type can lie, so look at what the bytes really are.
  const metadata = await sharp(upload).metadata().catch(() => undefined);
  if (!metadata || !ALLOWED_FORMATS.includes(metadata.format)) {
    throw new HttpError(415, "Please upload a JPEG, PNG or WebP image");
  }
  if (metadata.width * metadata.height > MAX_PIXELS) {
    throw new HttpError(413, "The image has too many pixels");
  }
  try {
    return await sharp(upload, { limitInputPixels: MAX_PIXELS })
      .autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch {
    throw new HttpError(415, "The image is damaged and can't be read");
  }
}

/** Stores images under random names, so nothing from the user ends up in a file path. */
export function createImageStore(uploadDir: string) {
  return {
    async save(jpeg: Buffer): Promise<string> {
      const name = `${randomUUID()}.jpg`;
      try {
        await writeFile(path.join(uploadDir, name), jpeg, { flag: "wx" });
      } catch (error) {
        await rm(path.join(uploadDir, name), { force: true }).catch(() => {});
        throw error;
      }
      return name;
    },
    async read(name: string): Promise<Buffer> {
      return readFile(path.join(uploadDir, name));
    },
    async remove(name: string): Promise<void> {
      await rm(path.join(uploadDir, name), { force: true });
    },
  };
}

export type ImageStore = ReturnType<typeof createImageStore>;
