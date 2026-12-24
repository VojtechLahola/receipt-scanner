import pg from "pg";

export type Pool = pg.Pool;
export type PoolClient = pg.PoolClient;

const { DATE, INT8 } = pg.types.builtins;

export function createPool(connectionString: string): Pool {
  return new pg.Pool({
    connectionString,
    types: {
      getTypeParser(oid: number, format?: "text" | "binary") {
        // By default pg turns a DATE into a local-time Date, which can shift it by a day.
        if (oid === DATE) return (value: string) => value;
        // Sums and counts are BIGINT, which pg returns as strings. Ours fit in a number.
        if (oid === INT8) return Number;
        return pg.types.getTypeParser(oid, format as "text");
      },
    },
  });
}

/** Runs `work` in a transaction: commits when it succeeds, rolls back when it throws. */
export async function withTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((rollbackError: Error) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    // Passing an error makes the pool discard a connection that couldn't roll back.
    client.release(broken);
  }
}
