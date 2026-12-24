import type { Receipt, ReceiptInput, ReceiptItem, ReceiptSummary } from "@receipt-scanner/shared";
import { type Pool, type PoolClient, withTransaction } from "./db.js";
import type { ScanResult } from "./scan.types.js";

// Every function takes the user's id and filters by it: that is what keeps accounts separate.

const SUMMARY_COLUMNS = `r.id, r.status, r.merchant, r.purchased_on AS "purchasedOn", r.currency,
  r.total, r.warnings, r.created_at AS "createdAt"`;

type SummaryRow = Omit<ReceiptSummary, "createdAt"> & { createdAt: Date };
type ReceiptRow = Omit<Receipt, "createdAt" | "items"> & { createdAt: Date };

export async function listReceipts(pool: Pool, userId: string, month?: string): Promise<ReceiptSummary[]> {
  const { rows } = await pool.query<SummaryRow>(
    `SELECT ${SUMMARY_COLUMNS},
            (SELECT count(*) FROM receipt_items i WHERE i.receipt_id = r.id) AS "itemCount"
     FROM receipts r
     WHERE r.user_id = $1
       AND ($2::date IS NULL OR (r.spent_on >= $2::date AND r.spent_on < $2::date + interval '1 month'))
     ORDER BY r.spent_on DESC, r.created_at DESC`,
    [userId, month ? `${month}-01` : null],
  );
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function findReceipt(db: Pool | PoolClient, userId: string, id: string): Promise<Receipt | undefined> {
  const receipts = await db.query<ReceiptRow>(
    `SELECT ${SUMMARY_COLUMNS}, r.raw_text AS "rawText"
     FROM receipts r WHERE r.id = $1 AND r.user_id = $2`,
    [id, userId],
  );
  const receipt = receipts.rows[0];
  if (!receipt) return undefined;

  const items = await db.query<ReceiptItem>(
    "SELECT name, quantity, amount, category FROM receipt_items WHERE receipt_id = $1 ORDER BY position",
    [id],
  );
  return { ...receipt, createdAt: receipt.createdAt.toISOString(), items: items.rows };
}

export async function findImageName(pool: Pool, userId: string, id: string): Promise<string | undefined> {
  const { rows } = await pool.query<{ image_name: string }>(
    "SELECT image_name FROM receipts WHERE id = $1 AND user_id = $2",
    [id, userId],
  );
  return rows[0]?.image_name;
}

export async function createReceipt(
  pool: Pool,
  userId: string,
  scan: ScanResult,
  imageName: string,
): Promise<Receipt> {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO receipts (user_id, merchant, purchased_on, currency, total, warnings, raw_text, image_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [userId, scan.merchant, scan.purchasedOn, scan.currency, scan.total, scan.warnings, scan.rawText, imageName],
    );
    const id = rows[0]!.id;
    await insertItems(client, id, scan.items);
    return (await findReceipt(client, userId, id))!;
  });
}

/** Saves the user's corrections and confirms the receipt. Returns undefined if it isn't theirs. */
export async function confirmReceipt(
  pool: Pool,
  userId: string,
  id: string,
  input: ReceiptInput,
  warnings: string[],
): Promise<Receipt | undefined> {
  return withTransaction(pool, async (client) => {
    // This also locks the row, so two saves at once can't mix their items.
    const { rowCount } = await client.query(
      `UPDATE receipts
       SET merchant = $3, purchased_on = $4, currency = $5, total = $6, warnings = $7, status = 'confirmed'
       WHERE id = $1 AND user_id = $2`,
      [id, userId, input.merchant, input.purchasedOn, input.currency, input.total, warnings],
    );
    if (rowCount === 0) return undefined;
    await client.query("DELETE FROM receipt_items WHERE receipt_id = $1", [id]);
    await insertItems(client, id, input.items);
    return findReceipt(client, userId, id);
  });
}

/** Returns the name of the image to delete, or undefined if there is no such receipt. */
export async function deleteReceipt(pool: Pool, userId: string, id: string): Promise<string | undefined> {
  const { rows } = await pool.query<{ image_name: string }>(
    "DELETE FROM receipts WHERE id = $1 AND user_id = $2 RETURNING image_name",
    [id, userId],
  );
  return rows[0]?.image_name;
}

/** Inserts all items with one query: unnest turns the four arrays into rows. */
async function insertItems(client: PoolClient, receiptId: string, items: ReceiptItem[]): Promise<void> {
  await client.query(
    `INSERT INTO receipt_items (receipt_id, name, quantity, amount, category, position)
     SELECT $1, * FROM unnest($2::text[], $3::float8[], $4::int[], $5::text[]) WITH ORDINALITY`,
    [
      receiptId,
      items.map((item) => item.name),
      items.map((item) => item.quantity),
      items.map((item) => item.amount),
      items.map((item) => item.category),
    ],
  );
}
