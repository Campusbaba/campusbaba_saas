import { Employee, User } from "../models";
import { AppError } from "../middlewares/errorHandler";
import { container } from "../composition/container";

export interface OrgAdminDto {
  id: string;
  email: string;
  role: "superadmin" | "admin";
  isActive: boolean;
  referenceId: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  name: string;
  position: string;
  department: string;
  phone: string;
  lastLogin: Date | null;
  createdAt: Date | null;
}

function buildAdminDto(user: any, staff: any): OrgAdminDto {
  const firstName = staff?.firstName || (user.role === "superadmin" ? "Organization" : "Admin");
  const lastName = staff?.lastName || (user.role === "superadmin" ? "Master" : "User");
  return {
    id: String(user._id || user.id),
    email: String(user.email),
    role: user.role === "superadmin" ? "superadmin" : "admin",
    isActive: user.isActive !== false,
    referenceId: String(user.referenceId || ""),
    employeeId: String(staff?.employeeId || ""),
    firstName,
    lastName,
    name: `${firstName} ${lastName}`.trim(),
    position: String(
      staff?.position || (user.role === "superadmin" ? "Organization SuperAdmin" : "Administrator")
    ),
    department: String(staff?.department || "Administration"),
    phone: String(staff?.phone || ""),
    lastLogin: user.lastLogin || null,
    createdAt: user.createdAt || null,
  };
}

/**
 * Lists all Organization SuperAdmins and Admins in the active RLS tenant context.
 */
export async function listTenantAdmins(): Promise<OrgAdminDto[]> {
  const [users, staffList] = await Promise.all([
    User.find({ role: { $in: ["superadmin", "admin"] } }).lean(),
    Employee.find().lean(),
  ]);

  const staffById = new Map<string, any>();
  for (const s of staffList) {
    staffById.set(String(s._id || s.id), s);
  }

  return users
    .map((u: any) => buildAdminDto(u, staffById.get(String(u.referenceId))))
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === "superadmin" ? -1 : 1;
      return a.email.localeCompare(b.email);
    });
}

/**
 * Creates a new Organization SuperAdmin or Admin inside the active RLS tenant context.
 */
export async function createTenantAdmin(input: {
  firstName?: string;
  lastName?: string;
  email: string;
  password: string;
  role?: "superadmin" | "admin";
  phone?: string;
  position?: string;
  department?: string;
  tenantSubdomain?: string;
  maxAdmins?: number;
}): Promise<OrgAdminDto> {
  const email = String(input.email || "").toLowerCase().trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError(400, "Valid email address is required");
  }
  if (!input.password || String(input.password).length < 6) {
    throw new AppError(400, "Password must be at least 6 characters");
  }

  const role: "superadmin" | "admin" =
    input.role === "superadmin" ? "superadmin" : "admin";

  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(409, "An account with this login email already exists");
  }

  if (input.tenantSubdomain && role === "admin") {
    const activeAdminsCount = await User.countDocuments({
      role: { $in: ["admin", "superadmin"] },
      isActive: true,
    });
    try {
      container.platformSaas.reserveQuotaSlot({
        tenantKey: input.tenantSubdomain,
        resource: "admins",
        currentCountInDb: activeAdminsCount,
        limit: input.maxAdmins || 15,
      });
    } catch (err: any) {
      throw new AppError(403, err.message);
    }
  }

  const prefix = role === "superadmin" ? "SADM" : "ADM";
  const firstName =
    input.firstName?.trim() || (role === "superadmin" ? "Organization" : "Admin");
  const lastName =
    input.lastName?.trim() || (role === "superadmin" ? "Master" : "User");

  const staff = await Employee.create({
    employeeId: `${prefix}-${Date.now().toString().slice(-6)}`,
    staff_type: role,
    firstName,
    lastName,
    email,
    phone: input.phone?.trim() || "+8801700000000",
    dateOfBirth: new Date("1985-01-01"),
    gender: "other",
    address: {
      street: "Campus HQ",
      city: "Dhaka",
      state: "Dhaka",
      zipCode: "1000",
      country: "Bangladesh",
    },
    position:
      input.position?.trim() ||
      (role === "superadmin" ? "Organization SuperAdmin" : "Administrator"),
    department: input.department?.trim() || "Administration",
    joiningDate: new Date(),
    salary: 0,
    status: "active",
    emergencyContact: {
      name: "Organization Office",
      relationship: "Office",
      phone: input.phone?.trim() || "+8801700000000",
    },
  });

  const user = await User.create({
    email,
    password: String(input.password),
    role,
    referenceId: staff._id,
    isActive: true,
  });

  return buildAdminDto(user, staff);
}

/**
 * Updates an Organization Admin or SuperAdmin's login ID (email), password, role, or status.
 */
export async function updateTenantAdmin(
  userId: string,
  patch: {
    email?: string;
    password?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    position?: string;
    role?: "superadmin" | "admin";
    isActive?: boolean;
  },
  actor: { id?: string; isPlatformSuperAdmin?: boolean }
): Promise<OrgAdminDto> {
  const target = await User.findById(userId).select("+password");
  if (!target || !["superadmin", "admin"].includes(target.role)) {
    throw new AppError(404, "Admin or SuperAdmin account not found");
  }

  const isTargetSuperAdmin = target.role === "superadmin";
  const willLoseSuperAdmin =
    isTargetSuperAdmin &&
    ((patch.role && patch.role !== "superadmin") || patch.isActive === false);

  if (willLoseSuperAdmin) {
    const activeSuperAdmins = await User.find({
      role: "superadmin",
      isActive: true,
    }).lean();
    const otherActiveSuperAdmins = activeSuperAdmins.filter(
      (u: any) => String(u._id || u.id) !== String(target._id)
    );
    if (otherActiveSuperAdmins.length === 0) {
      throw new AppError(
        400,
        "Cannot demote or disable the last active Organization SuperAdmin"
      );
    }
  }

  if (
    !actor.isPlatformSuperAdmin &&
    actor.id &&
    String(actor.id) === String(target._id) &&
    patch.isActive === false
  ) {
    throw new AppError(400, "You cannot deactivate your own active account");
  }

  if (typeof patch.email === "string" && patch.email.trim()) {
    const normalizedEmail = patch.email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new AppError(400, "Please provide a valid email address");
    }
    const duplicate = await User.findOne({ email: normalizedEmail });
    if (duplicate && String(duplicate._id) !== String(target._id)) {
      throw new AppError(409, "An account with this login email already exists");
    }
    target.email = normalizedEmail;
  }

  if (typeof patch.password === "string" && patch.password.length > 0) {
    if (patch.password.length < 6) {
      throw new AppError(400, "Password must be at least 6 characters");
    }
    target.password = patch.password;
  }

  if (patch.role === "superadmin" || patch.role === "admin") {
    target.role = patch.role;
  }

  if (patch.isActive !== undefined) {
    target.isActive = Boolean(patch.isActive);
  }

  await target.save();

  let staff = target.referenceId ? await Employee.findById(target.referenceId) : null;
  if (staff) {
    staff.email = target.email;
    staff.staff_type = target.role;
    if (typeof patch.firstName === "string" && patch.firstName.trim()) {
      staff.firstName = patch.firstName.trim();
    }
    if (typeof patch.lastName === "string" && patch.lastName.trim()) {
      staff.lastName = patch.lastName.trim();
    }
    if (typeof patch.phone === "string" && patch.phone.trim()) {
      staff.phone = patch.phone.trim();
    }
    if (typeof patch.position === "string" && patch.position.trim()) {
      staff.position = patch.position.trim();
    }
    staff.status = target.isActive ? "active" : "inactive";
    await staff.save();
  }

  return buildAdminDto(target, staff);
}

/**
 * Deletes an Organization Admin or SuperAdmin membership (with safety guards).
 */
export async function deleteTenantAdmin(
  userId: string,
  actor: { id?: string; isPlatformSuperAdmin?: boolean }
): Promise<void> {
  const target = await User.findById(userId);
  if (!target || !["superadmin", "admin"].includes(target.role)) {
    throw new AppError(404, "Admin or SuperAdmin account not found");
  }

  if (!actor.isPlatformSuperAdmin && actor.id && String(actor.id) === String(target._id)) {
    throw new AppError(400, "You cannot remove your own currently signed-in account");
  }

  if (target.role === "superadmin") {
    const activeSuperAdmins = await User.find({
      role: "superadmin",
      isActive: true,
    }).lean();
    const others = activeSuperAdmins.filter(
      (u: any) => String(u._id || u.id) !== String(target._id)
    );
    if (others.length === 0) {
      throw new AppError(
        400,
        "Cannot remove the last active Organization SuperAdmin"
      );
    }
  }

  await User.findByIdAndDelete(String(target._id));

  if (target.referenceId) {
    const otherRefs = await User.find({ referenceId: target.referenceId }).lean();
    if (otherRefs.length === 0) {
      await Employee.findByIdAndDelete(String(target.referenceId));
    }
  }
}
