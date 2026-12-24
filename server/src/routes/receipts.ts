import type { Receipt, ReceiptInput } from "@receipt-scanner/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { requireUser } from "../auth.js";
import type { Pool } from "../db.js";
import { HttpError } from "../errors.js";
import { type ImageStore, toStoredJpeg } from "../images.js";
import {
  confirmReceipt, createReceipt, deleteReceipt, findImageName, findReceipt, listReceipts,
} from "../receipts.repo.js";
import type { ScanReceipt, ScanResult } from "../scan.types.js";
import { isUuid, limitScanResult, listQuerySchema, parseInput, receiptInputSchema } from "../schemas.js";

interface Options {
  pool: Pool;
  images: ImageStore;
  scanReceipt: ScanReceipt;
  validateReceipt: (input: ReceiptInput) => string[];
  maxUploadsPerMinute: number;
}

type WithId = { Params: { id: string } };

export async function receiptRoutes(app: FastifyInstance, options: Options) {
  const { pool, images, scanReceipt, validateReceipt, maxUploadsPerMinute } = options;

  app.addHook("onRequest", requireUser(pool));

  const uploadRateLimit = {
    max: maxUploadsPerMinute,
    timeWindow: "1 minute",
    hook: "preHandler" as const, // runs after requireUser, so the limit can be per user
    keyGenerator: (request: FastifyRequest) => request.user.id,
  };

  app.post("/", { config: { rateLimit: uploadRateLimit } }, async (request, reply) => {
    const upload = await readUpload(request);
    const jpeg = await toStoredJpeg(upload);
    // The scanner gets the original, because re-encoding blurs small print.
    const scan = limitScanResult(await runScan(scanReceipt, upload));

    const imageName = await images.save(jpeg);
    let receipt: Receipt;
    try {
      receipt = await createReceipt(pool, request.user.id, scan, imageName);
    } catch (error) {
      await images.remove(imageName);
      throw error;
    }
    return reply.code(201).send({ receipt });
  });

  app.get("/", async (request) => {
    const { month } = parseInput(listQuerySchema, request.query);
    return { receipts: await listReceipts(pool, request.user.id, month) };
  });

  app.get<WithId>("/:id", async (request) => {
    const receipt = await findReceipt(pool, request.user.id, receiptId(request.params.id));
    if (!receipt) throw notFound();
    return { receipt };
  });

  app.get<WithId>("/:id/image", async (request, reply) => {
    const imageName = await findImageName(pool, request.user.id, receiptId(request.params.id));
    if (!imageName) throw notFound();
    const image = await images.read(imageName);
    return reply.type("image/jpeg").header("Cache-Control", "private, max-age=3600").send(image);
  });

  app.put<WithId>("/:id", async (request) => {
    const id = receiptId(request.params.id);
    const input = parseInput(receiptInputSchema, request.body);
    const receipt = await confirmReceipt(pool, request.user.id, id, input, validateReceipt(input));
    if (!receipt) throw notFound();
    return { receipt };
  });

  app.delete<WithId>("/:id", async (request, reply) => {
    const imageName = await deleteReceipt(pool, request.user.id, receiptId(request.params.id));
    if (!imageName) throw notFound();
    // The receipt is already gone, so a leftover file is worth a log entry but not an error.
    await images.remove(imageName).catch((error) => request.log.error(error, "Could not delete image"));
    return reply.code(204).send();
  });
}

const notFound = () => new HttpError(404, "Receipt not found");

function receiptId(id: string): string {
  if (!isUuid(id)) throw notFound();
  return id;
}

async function readUpload(request: FastifyRequest): Promise<Buffer> {
  if (!request.isMultipart()) throw new HttpError(415, "Send the image as multipart/form-data");
  const part = await request.file();
  if (!part || part.fieldname !== "file") throw new HttpError(400, 'Add the image in the "file" field');
  return part.toBuffer(); // throws a 413 when the file is over the limit
}

async function runScan(scanReceipt: ScanReceipt, image: Buffer): Promise<ScanResult> {
  try {
    return await scanReceipt(image);
  } catch (error) {
    // See ScanError in scan.types.ts.
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    if (code === "NO_TEXT") throw new HttpError(422, "No text found in the image. Try a sharper photo.");
    if (code === "UNREADABLE_IMAGE") throw new HttpError(422, "The image can't be read. Try another photo.");
    throw error;
  }
}
