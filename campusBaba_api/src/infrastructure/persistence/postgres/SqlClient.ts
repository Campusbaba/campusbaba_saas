import { Pool, PoolClient } from "pg";

/** Minimal SQL surface shared by node-postgres and PGlite. */
export interface SqlTx {
  query<R = any>(text: string, params?: unknown[]): Promise<{ rows: R[] }>;
}

export interface SqlClient {
  readonly kind: "postgres" | "pglite";
  query<R = any>(text: string, params?: unknown[]): Promise<{ rows: R[] }>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export class PgPoolSqlClient implements SqlClient {
  readonly kind = "postgres" as const;
  constructor(private readonly pool: Pool) {}

  async query<R = any>(text: string, params: unknown[] = []) {
    const res = await this.pool.query(text, params as any[]);
    return { rows: res.rows as R[] };
  }

  async exec(sql: string) {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn({
        query: async (text, params = []) => {
          const r = await client.query(text, params as any[]);
          return { rows: r.rows };
        },
      });
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async close() {
    await this.pool.end();
  }
}

/**
 * PGlite (PostgreSQL compiled to WASM) — a real Postgres engine for local
 * development and integration tests without Docker. Data persists to `dataDir`.
 */
export class PgliteSqlClient implements SqlClient {
  readonly kind = "pglite" as const;
  private chain: Promise<unknown> = Promise.resolve();

  private constructor(private readonly db: any) {}

  static async open(dataDir?: string): Promise<PgliteSqlClient> {
    // Loaded lazily so production builds never need the WASM bundle.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PGlite } = require("@electric-sql/pglite");
    const db = dataDir
      ? new PGlite(dataDir, { relaxedDurability: true })
      : new PGlite({ relaxedDurability: true });
    await db.waitReady;
    return new PgliteSqlClient(db);
  }

  /** PGlite is single-connection: serialise work so transactions never interleave. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => undefined);
    return next;
  }

  query<R = any>(text: string, params: unknown[] = []) {
    return this.serial(async () => {
      const r = await this.db.query(text, params);
      return { rows: r.rows as R[] };
    });
  }

  exec(sql: string) {
    return this.serial(async () => {
      await this.db.exec(sql);
    });
  }

  transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T> {
    return this.serial(async () => {
      await this.db.exec("BEGIN");
      try {
        const result = await fn({
          query: async (text, params = []) => {
            const r = await this.db.query(text, params);
            return { rows: r.rows };
          },
        });
        await this.db.exec("COMMIT");
        return result;
      } catch (err) {
        await this.db.exec("ROLLBACK").catch(() => undefined);
        throw err;
      }
    });
  }

  async close() {
    await this.serial(async () => {
      await this.db.close();
    });
  }
}
