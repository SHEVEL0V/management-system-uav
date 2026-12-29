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
  | "repairs.manage"
  | "requests.manage"
  | "history.view";

export const menuSections = [
  { id: "drones", label: "БпЛА", permission: "drones.view" },
  { id: "dictionaries", label: "Довідники", permission: "dictionaries.view" },
  { id: "inventory", label: "Склад", permission: "inventory.view" },
  { id: "repairs", label: "Ремонти", permission: "repairs.view" },
  { id: "requests", label: "Заявки", permission: "requests.view" },
  { id: "history", label: "Історія операцій", permission: "history.view" },
  { id: "settings", label: "Налаштування", permission: "settings.manage" },
] as const satisfies readonly {
  id: string;
  label: string;
  permission: Permission;
}[];

export type MenuSection = (typeof menuSections)[number]["id"];
export type AccessProfile = {
  role: AccessRole;
  allowedSections: MenuSection[] | null;
};

const permissionSections: Record<Permission, MenuSection | null> = {
  "dashboard.view": null,
  "users.manage": null,
  "drones.view": "drones",
  "drones.edit": "drones",
  "dictionaries.view": "dictionaries",
  "dictionaries.manage": "dictionaries",
  "inventory.view": "inventory",
  "inventory.manage": "inventory",
  "repairs.view": "repairs",
  "repairs.edit": "repairs",
  "repairs.manage": "repairs",
  "requests.view": "requests",
  "requests.edit": "requests",
  "requests.manage": "requests",
  "history.view": "history",
  "settings.manage": "settings",
};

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
    "repairs.manage",
    "requests.manage",
    "history.view",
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
    "repairs.manage",
    "requests.manage",
    "history.view",
  ],
  viewer: [
    "dashboard.view",
    "dictionaries.view",
    "drones.view",
    "repairs.view",
    "requests.view",
    "inventory.view",
    "history.view",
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

export function callsignFromClaims(
  claims: Record<string, unknown>,
): string | null {
  if (typeof claims.callsign !== "string") return null;
  const normalized = claims.callsign.trim();
  return normalized.length > 0 && normalized.length <= 64 ? normalized : null;
}

export function isMenuSection(value: unknown): value is MenuSection {
  return menuSections.some((section) => section.id === value);
}

export function sectionsFromClaims(
  claims: Record<string, unknown>,
): MenuSection[] | null {
  if (!("allowedSections" in claims)) return null;
  if (!Array.isArray(claims.allowedSections) || !claims.allowedSections.every(isMenuSection)) {
    return [];
  }
  return claims.allowedSections;
}

export function availableSections(role: AccessRole): MenuSection[] {
  return menuSections
    .filter((section) => rolePermissions[role].includes(section.permission))
    .map((section) => section.id);
}

export function hasPermission(
  user: AccessProfile,
  permission: Permission,
): boolean {
  const section = permissionSections[permission];
  return (
    rolePermissions[user.role].includes(permission) &&
    (!section || user.allowedSections === null || user.allowedSections.includes(section))
  );
}
