import crypto from "crypto";
import { AuditPort } from "../../ports";
import type { DurableCollection } from "../../ports/PersistencePort";

/**
 * Four-eyes approvals for irreversible platform operations (tenant purge, forced purge inside the
 * retention window, …). The requester can never approve their own request; requests expire.
 */
export type ApprovalAction = "tenant.purge";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "executed" | "expired" | "failed";

export interface ApprovalRequest {
  id: string;
  action: ApprovalAction;
  targetId: string;
  payload: Record<string, unknown>;
  reason: string;
  requestedBy: string;
  requestedAt: Date;
  expiresAt: Date;
  status: ApprovalStatus;
  decidedBy?: string | null;
  decidedAt?: Date | null;
  decisionNote?: string | null;
  result?: unknown;
  error?: string | null;
}

export type ApprovalExecutor = (req: ApprovalRequest, approverId: string) => Promise<unknown>;

const TTL_HOURS = 72;

export class PlatformApprovalService {
  private readonly requests = new Map<string, ApprovalRequest>();
  private readonly executors = new Map<ApprovalAction, ApprovalExecutor>();

  constructor(private readonly deps: { audit: AuditPort }) {}

  durableCollections(): DurableCollection[] {
    return [
      {
        name: "platform.approvals",
        snapshot: () => Array.from(this.requests.entries()),
        restore: (entries) => {
          this.requests.clear();
          for (const [id, raw] of entries) {
            const r = raw as ApprovalRequest;
            this.requests.set(id, {
              ...r,
              requestedAt: new Date(r.requestedAt),
              expiresAt: new Date(r.expiresAt),
              decidedAt: r.decidedAt ? new Date(r.decidedAt) : null,
            });
          }
        },
      },
    ];
  }

  registerExecutor(action: ApprovalAction, exec: ApprovalExecutor) {
    this.executors.set(action, exec);
  }

  private expire() {
    const now = Date.now();
    for (const r of this.requests.values()) {
      if (r.status === "pending" && r.expiresAt.getTime() < now) r.status = "expired";
    }
  }

  async request(input: {
    action: ApprovalAction;
    targetId: string;
    payload?: Record<string, unknown>;
    reason: string;
    requestedBy: string;
  }): Promise<ApprovalRequest> {
    this.expire();
    if (!input.reason || input.reason.trim().length < 10) {
      throw new Error("A reason of at least 10 characters is required");
    }
    const dup = Array.from(this.requests.values()).find(
      (r) => r.status === "pending" && r.action === input.action && r.targetId === input.targetId
    );
    if (dup) return dup;
    const now = new Date();
    const req: ApprovalRequest = {
      id: crypto.randomUUID(),
      action: input.action,
      targetId: input.targetId,
      payload: input.payload || {},
      reason: input.reason.trim().slice(0, 1000),
      requestedBy: input.requestedBy,
      requestedAt: now,
      expiresAt: new Date(now.getTime() + TTL_HOURS * 3600_000),
      status: "pending",
    };
    this.requests.set(req.id, req);
    await this.deps.audit.record({
      actorUserId: input.requestedBy,
      action: "platform.approval_requested",
      entityType: "ApprovalRequest",
      entityId: req.id,
      metadata: { action: req.action, targetId: req.targetId, reason: req.reason },
    });
    return req;
  }

  list(filter: { status?: ApprovalStatus } = {}): ApprovalRequest[] {
    this.expire();
    return Array.from(this.requests.values())
      .filter((r) => !filter.status || r.status === filter.status)
      .sort((a, b) => b.requestedAt.getTime() - a.requestedAt.getTime());
  }

  get(id: string): ApprovalRequest | undefined {
    this.expire();
    return this.requests.get(id);
  }

  async decide(id: string, approverId: string, decision: "approve" | "reject", note?: string): Promise<ApprovalRequest> {
    this.expire();
    const req = this.requests.get(id);
    if (!req) throw new Error("Approval request not found");
    if (req.status !== "pending") throw new Error(`Request is already ${req.status}`);
    if (req.requestedBy === approverId) {
      throw new Error("Four-eyes rule: the requester cannot approve their own request");
    }
    req.decidedBy = approverId;
    req.decidedAt = new Date();
    req.decisionNote = note ? String(note).slice(0, 1000) : null;

    if (decision === "reject") {
      req.status = "rejected";
    } else {
      req.status = "approved";
      const exec = this.executors.get(req.action);
      if (!exec) throw new Error(`No executor registered for ${req.action}`);
      try {
        req.result = await exec(req, approverId);
        req.status = "executed";
      } catch (e: any) {
        req.status = "failed";
        req.error = String(e?.message || e);
      }
    }
    await this.deps.audit.record({
      actorUserId: approverId,
      action: `platform.approval_${req.status}`,
      entityType: "ApprovalRequest",
      entityId: req.id,
      metadata: { action: req.action, targetId: req.targetId, requestedBy: req.requestedBy, note: req.decisionNote, error: req.error },
    });
    return req;
  }
}
