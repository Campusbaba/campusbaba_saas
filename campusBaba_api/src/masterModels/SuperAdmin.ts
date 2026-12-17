import crypto from "crypto";
import bcrypt from "bcryptjs";
import type { DurableCollection } from "../ports/PersistencePort";
import type { PlatformRole } from "../domain/rbac/PlatformPermissions";

export interface ISuperAdmin {
  id: string;
  _id: string;
  name: string;
  email: string;
  password: string;
  isActive: boolean;
  role: PlatformRole;
  mfaEnabled: boolean;
  /** AES-256-GCM envelope (JSON) of the TOTP secret. */
  mfaSecretEnc?: string | null;
  /** Pending secret during enrolment, not yet confirmed. */
  mfaPendingSecretEnc?: string | null;
  failedLoginCount: number;
  lockedUntil?: Date | null;
  lastLoginAt?: Date | null;
  mustChangePassword: boolean;
  /** Incremented on logout, password/role change: invalidates every issued platform token. */
  tokenVersion: number;
  /** Last accepted TOTP time-step (replay protection). */
  mfaLastStep?: number | null;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const platformAdminsStore = new Map<string, ISuperAdmin>();
/** Only a complete bcrypt hash is stored as-is (used when restoring/migrating records). */
const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function withMethods(raw: Partial<ISuperAdmin> & { id: string }): ISuperAdmin {
  const defaults = {
    failedLoginCount: 0,
    mfaEnabled: false,
    mustChangePassword: false,
    role: "owner" as PlatformRole,
    tokenVersion: 0,
  };
  const rec = Object.assign(defaults, raw) as ISuperAdmin;
  rec.comparePassword = async function (candidatePassword: string) {
    return bcrypt.compare(candidatePassword, this.password);
  };
  return rec;
}

export const superAdminDurableCollection: DurableCollection = {
  name: "platform.admins",
  snapshot: () => Array.from(platformAdminsStore.entries()),
  restore: (entries) => {
    platformAdminsStore.clear();
    for (const [id, raw] of entries) {
      const r = raw as any;
      platformAdminsStore.set(id, withMethods({ ...r, id, _id: id }));
    }
  },
};

/** Removes secrets before a platform admin is returned to a client. */
export function toPublicAdmin(a: ISuperAdmin) {
  return {
    id: a.id,
    name: a.name,
    email: a.email,
    role: a.role,
    isActive: a.isActive,
    mfaEnabled: a.mfaEnabled,
    lastLoginAt: a.lastLoginAt || null,
    lockedUntil: a.lockedUntil || null,
    createdAt: a.createdAt,
  };
}

export const SuperAdmin = {
  async findOne(filter: { email?: string; id?: string; _id?: string }): Promise<ISuperAdmin | null> {
    if (filter.email) {
      const normalized = filter.email.toLowerCase().trim();
      for (const admin of platformAdminsStore.values()) {
        if (admin.email === normalized) return admin;
      }
      return null;
    }
    const id = filter.id || filter._id;
    if (id) {
      return platformAdminsStore.get(String(id)) || null;
    }
    return null;
  },

  async findById(id: string): Promise<ISuperAdmin | null> {
    return platformAdminsStore.get(String(id)) || null;
  },

  async list(): Promise<ISuperAdmin[]> {
    return Array.from(platformAdminsStore.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  },

  async count(): Promise<number> {
    return platformAdminsStore.size;
  },

  async create(input: {
    name: string;
    email: string;
    password: string;
    isActive?: boolean;
    role?: PlatformRole;
    mustChangePassword?: boolean;
  }): Promise<ISuperAdmin> {
    const email = input.email.toLowerCase().trim();
    for (const a of platformAdminsStore.values()) {
      if (a.email === email) throw new Error("A platform admin with this email already exists");
    }
    const id = crypto.randomUUID();
    const hashedPassword = BCRYPT_HASH_RE.test(String(input.password))
      ? input.password
      : await bcrypt.hash(input.password, 12);

    const record = withMethods({
      id,
      _id: id,
      name: input.name,
      email,
      password: hashedPassword,
      isActive: input.isActive ?? true,
      role: input.role || "owner",
      mfaEnabled: false,
      mfaSecretEnc: null,
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: null,
      mustChangePassword: input.mustChangePassword ?? false,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    platformAdminsStore.set(id, record);
    return record;
  },

  async update(id: string, patch: Partial<Omit<ISuperAdmin, "id" | "_id" | "comparePassword">>): Promise<ISuperAdmin | null> {
    const existing = platformAdminsStore.get(id);
    if (!existing) return null;
    if (patch.password && !BCRYPT_HASH_RE.test(String(patch.password))) {
      patch.password = await bcrypt.hash(String(patch.password), 12);
    }
    Object.assign(existing, patch, { updatedAt: new Date() });
    return existing;
  },

  async remove(id: string): Promise<boolean> {
    return platformAdminsStore.delete(id);
  },
};
