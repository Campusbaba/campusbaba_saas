import crypto from "crypto";
import {
  AuditEntry,
  DurableCollection,
  PersistencePort,
  PlatformRecordChange,
} from "../../ports";
import { RlsTenantStore } from "../../infrastructure/persistence/postgres/rlsTransaction";

export interface AuditSink {
  drainNewEntries(): AuditEntry[];
  restoreEntries(entries: AuditEntry[]): void;
  requeue(entries: AuditEntry[]): void;
}

/**
 * Coordinates durable persistence of all in-process state:
 * - hydrates platform state, then each tenant's rows (under that tenant's RLS context)
 * - captures changes and writes them to PostgreSQL before mutating requests are acknowledged
 * - periodically sweeps for background changes (lazy trial expiry, queued jobs)
 *
 * Single-writer model: run exactly one API instance per database (see docs/08).
 */
export class DurabilityService {
  private readonly collections: DurableCollection[] = [];
  private readonly platformHashes = new Map<string, string>();
  private active = false;
  private flushChain: Promise<void> = Promise.resolve();
  private timer: NodeJS.Timeout | null = null;
  private lastError: string | null = null;
  private lastFlushAt: Date | null = null;

  constructor(
    private readonly deps: {
      persistence: PersistencePort;
      rlsStore: RlsTenantStore;
      audit: AuditSink;
      listTenantKeys: () => string[];
    }
  ) {}

  register(...collections: DurableCollection[]): void {
    this.collections.push(...collections);
  }

  get isActive(): boolean {
    return this.active;
  }

  get driverName(): string {
    return this.deps.persistence.driverName;
  }

  status() {
    return {
      driver: this.deps.persistence.driverName,
      active: this.active,
      lastFlushAt: this.lastFlushAt,
      lastError: this.lastError,
    };
  }

  private static hash(value: unknown): string {
    return crypto.createHash("sha1").update(JSON.stringify(value ?? null)).digest("base64");
  }

  /**
   * Loads all persisted state. Returns true if the database already held data
   * (so seeding should be skipped).
   */
  async start(opts: { flushIntervalMs?: number } = {}): Promise<{ restored: boolean; tenantRows: number }> {
    await this.deps.persistence.init();
    const snapshot = await this.deps.persistence.loadPlatform();

    const byCollection = new Map<string, Array<[string, unknown]>>();
    for (const rec of snapshot.platform) {
      if (!byCollection.has(rec.collection)) byCollection.set(rec.collection, []);
      byCollection.get(rec.collection)!.push([rec.id, rec.data]);
      this.platformHashes.set(`${rec.collection}\u0000${rec.id}`, DurabilityService.hash(rec.data));
    }
    for (const c of this.collections) {
      const entries = byCollection.get(c.name);
      if (entries && entries.length > 0) c.restore(entries);
    }
    // Re-hash after restore so in-memory normalisation doesn't trigger a rewrite.
    for (const c of this.collections) {
      for (const [id, value] of c.snapshot()) {
        if (this.platformHashes.has(`${c.name}\u0000${id}`)) {
          this.platformHashes.set(`${c.name}\u0000${id}`, DurabilityService.hash(value));
        }
      }
    }
    this.deps.audit.restoreEntries(snapshot.audit.map((a) => a.data as unknown as AuditEntry));

    let tenantRows = 0;
    for (const tenantKey of this.deps.listTenantKeys()) {
      const rows = await this.deps.persistence.loadTenantRows(tenantKey);
      tenantRows += this.deps.rlsStore.restoreTenantRows(tenantKey, rows);
    }

    this.deps.rlsStore.enableChangeTracking();
    this.active = true;

    const interval = opts.flushIntervalMs ?? 2000;
    if (interval > 0) {
      this.timer = setInterval(() => {
        this.flush().catch(() => undefined);
      }, interval);
      this.timer.unref();
    }

    return { restored: snapshot.platform.length > 0, tenantRows };
  }

  /** Writes all pending changes. Concurrent callers share one serial queue. */
  flush(): Promise<void> {
    if (!this.active) return Promise.resolve();
    const run = this.flushChain.then(() => this.flushOnce());
    this.flushChain = run.catch(() => undefined);
    return run;
  }

  private async flushOnce(): Promise<void> {
    const platformChanges: PlatformRecordChange[] = [];
    const nextHashes = new Map<string, string>();
    for (const c of this.collections) {
      const seen = new Set<string>();
      for (const [id, value] of c.snapshot()) {
        const key = `${c.name}\u0000${id}`;
        seen.add(key);
        const h = DurabilityService.hash(value);
        if (this.platformHashes.get(key) !== h) {
          platformChanges.push({ collection: c.name, id, data: value });
          nextHashes.set(key, h);
        }
      }
      for (const key of Array.from(this.platformHashes.keys())) {
        if (key.startsWith(`${c.name}\u0000`) && !seen.has(key)) {
          platformChanges.push({ collection: c.name, id: key.split("\u0000")[1], deleted: true });
          nextHashes.set(key, "");
        }
      }
    }

    const tenantChanges = this.deps.rlsStore.drainChanges();
    const auditEntries = this.deps.audit.drainNewEntries();

    try {
      await this.deps.persistence.writePlatformChanges(platformChanges);
      for (const [k, h] of nextHashes) {
        if (h) this.platformHashes.set(k, h);
        else this.platformHashes.delete(k);
      }
      await this.deps.persistence.writeTenantChanges(tenantChanges);
      await this.deps.persistence.appendAudit(
        auditEntries.map((e) => ({
          id: String(e.id),
          tenantId: e.tenantId ?? null,
          data: { ...e } as Record<string, unknown>,
          createdAt: e.createdAt ? new Date(e.createdAt) : new Date(),
        }))
      );
      this.lastError = null;
      this.lastFlushAt = new Date();
    } catch (err: any) {
      this.deps.rlsStore.requeueChanges(tenantChanges);
      this.deps.audit.requeue(auditEntries);
      this.lastError = err?.message || String(err);
      throw err;
    }
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.active) await this.flush().catch(() => undefined);
    this.active = false;
    await this.deps.persistence.close();
  }
}
