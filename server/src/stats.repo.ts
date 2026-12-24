import type { Stats } from "@receipt-scanner/shared";
import type { Pool } from "./db.js";

const DEFAULT_CURRENCY = "CZK";

// The user's confirmed receipts in one currency. Without a total, the sum of the items is used.
// Parameters: $1 user id, $2 currency, $3 first day of the month.
const SPENDING = `spending AS (
  SELECT r.id, r.merchant, r.spent_on, items.amount AS items_amount,
         COALESCE(r.total, items.amount) AS amount
  FROM receipts r
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(i.amount), 0) AS amount FROM receipt_items i WHERE i.receipt_id = r.id
  ) items
  WHERE r.user_id = $1 AND r.currency = $2 AND r.status = 'confirmed'
), this_month AS (
  SELECT * FROM spending WHERE spent_on >= $3::date AND spent_on < $3::date + interval '1 month'
)`;

async function mostUsedCurrency(pool: Pool, userId: string): Promise<string> {
  const { rows } = await pool.query<{ currency: string }>(
    `SELECT currency FROM receipts WHERE user_id = $1 AND status = 'confirmed'
     GROUP BY currency ORDER BY count(*) DESC, currency LIMIT 1`,
    [userId],
  );
  return rows[0]?.currency ?? DEFAULT_CURRENCY;
}

export async function getStats(pool: Pool, userId: string, month: string, requestedCurrency?: string): Promise<Stats> {
  const currency = requestedCurrency ?? (await mostUsedCurrency(pool, userId));
  const params = [userId, currency, `${month}-01`];

  const [summary, byCategory, byMonth, topMerchants] = await Promise.all([
    pool.query<{ total: number; receiptCount: number }>(
      `WITH ${SPENDING}
       SELECT COALESCE(sum(amount), 0)::bigint AS total, count(*) AS "receiptCount" FROM this_month`,
      params,
    ),
    // The second half puts whatever the items don't explain into "other",
    // so that the categories always add up to the total.
    pool.query<Stats["byCategory"][number]>(
      `WITH ${SPENDING}
       SELECT category, sum(amount)::bigint AS amount
       FROM (
         SELECT i.category, i.amount FROM this_month m JOIN receipt_items i ON i.receipt_id = m.id
         UNION ALL
         SELECT 'other', amount - items_amount FROM this_month
       ) parts
       GROUP BY category HAVING sum(amount) <> 0
       ORDER BY amount DESC, category`,
      params,
    ),
    pool.query<Stats["byMonth"][number]>(
      `WITH ${SPENDING}
       SELECT to_char(m.start, 'YYYY-MM') AS month, COALESCE(sum(s.amount), 0)::bigint AS amount
       FROM generate_series($3::date - interval '5 months', $3::date, interval '1 month') AS m(start)
       LEFT JOIN spending s ON s.spent_on >= m.start AND s.spent_on < m.start + interval '1 month'
       GROUP BY m.start ORDER BY m.start`,
      params,
    ),
    pool.query<Stats["topMerchants"][number]>(
      `WITH ${SPENDING}
       SELECT merchant, sum(amount)::bigint AS amount, count(*) AS count
       FROM this_month WHERE merchant IS NOT NULL
       GROUP BY merchant ORDER BY amount DESC, merchant LIMIT 5`,
      params,
    ),
  ]);

  return {
    currency,
    total: summary.rows[0]!.total,
    receiptCount: summary.rows[0]!.receiptCount,
    byCategory: byCategory.rows,
    byMonth: byMonth.rows,
    topMerchants: topMerchants.rows,
  };
}
