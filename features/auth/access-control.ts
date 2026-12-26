export const accessRoles = ["admin", "operator", "viewer"] as const;

export type AccessRole = (typeof accessRoles)[number];
export type Permission =
  | "dashboard.view"
  | "drones.view"
  | "drones.edit"
  | "repairs.view"
  | "repairs.edit"
  | "requests.view"
  | "requests.edit"
  | "users.manage"
  | "settings.manage"
  | "dictionaries.view"
  | "dictionaries.manage"
  | "inventory.view"
  | "inventory.manage"
  | "batches.view"
  | "batches.manage"
  | "repairs.manage"
  | "requests.manage";

const rolePermissions: Record<AccessRole, readonly Permission[]> = {
  admin: [
    "dashboard.view",
    "drones.view",
    "drones.edit",
    "repairs.view",
    "repairs.edit",
    "requests.view",
    "requests.edit",
    "users.manage",
    "settings.manage",
    "dictionaries.view",
    "dictionaries.manage",
    "inventory.view",
    "inventory.manage",
    "batches.view",
    "batches.manage",
    "repairs.manage",
    "requests.manage",
  ],
  operator: [
    "dashboard.view",
    "drones.view",
    "drones.edit",
    "repairs.view",
    "repairs.edit",
    "requests.view",
    "requests.edit",
    "dictionaries.view",
    "inventory.view",
    "inventory.manage",
    "batches.view",
    "batches.manage",
    "repairs.manage",
    "requests.manage",
  ],
  viewer: [
    "dashboard.view",
    "dictionaries.view",
    "drones.view",
    "repairs.view",
    "requests.view",
    "inventory.view",
    "batches.view",
  ],
};

export function isAccessRole(value: unknown): value is AccessRole {
  return accessRoles.some((role) => role === value);
}

export function accessRoleFromClaims(
  claims: Record<string, unknown>,
): AccessRole | null {
  if (isAccessRole(claims.role)) return claims.role;
  return claims.admin === true ? "admin" : null;
}

export function hasPermission(
  role: AccessRole,
  permission: Permission,
): boolean {
  return rolePermissions[role].includes(permission);
}
