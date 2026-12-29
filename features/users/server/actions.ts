"use server";

import { FirebaseAuthError } from "firebase-admin/auth";
import {
  accessRoleFromClaims,
  availableSections,
  callsignFromClaims,
  hasPermission,
  isAccessRole,
  isMenuSection,
  sectionsFromClaims,
  type MenuSection,
} from "@/features/auth/access-control";
import { getCurrentUser } from "@/features/auth/server/session";
import { getAdminAuth } from "@/lib/firebase-admin";

const pageSize = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getAdministrator() {
  const requester = await getCurrentUser();
  if (!requester || !hasPermission(requester, "users.manage")) return null;
  return requester;
}

export async function getUsersPage(
  token?: unknown,
): Promise<
  | {
      users: Array<{
        uid: string;
        email: string | null;
        displayName: string | null;
        callsign: string | null;
        disabled: boolean;
        role: ReturnType<typeof accessRoleFromClaims>;
        allowedSections: MenuSection[] | null;
      }>;
      nextPageToken: string | null;
    }
  | { error: string }
> {
  const requester = await getAdministrator();
  if (!requester) return { error: "Administrator access required." };
  if (
    token !== undefined &&
    token !== null &&
    (typeof token !== "string" || token.length > 4096)
  ) {
    return { error: "Invalid page token." };
  }

  const result = await getAdminAuth().listUsers(
    pageSize,
    typeof token === "string" ? token || undefined : undefined,
  );
  return {
    users: result.users.map((user) => ({
      uid: user.uid,
      email: user.email ?? null,
      displayName: user.displayName ?? null,
      callsign: callsignFromClaims(user.customClaims ?? {}),
      disabled: user.disabled,
      role: accessRoleFromClaims(user.customClaims ?? {}),
      allowedSections: sectionsFromClaims(user.customClaims ?? {}),
    })),
    nextPageToken: result.pageToken ?? null,
  };
}

export async function updateUserRole(
  payload: unknown,
): Promise<{ status?: "updated" | "unchanged"; error?: string }> {
  const requester = await getAdministrator();
  if (!requester) return { error: "Administrator access required." };
  if (
    !isRecord(payload) ||
    typeof payload.uid !== "string" ||
    payload.uid.length === 0 ||
    payload.uid.length > 128 ||
    (payload.role !== "none" && !isAccessRole(payload.role))
  ) {
    return { error: "Invalid user or role." };
  }

  const auth = getAdminAuth();
  let target;
  try {
    target = await auth.getUser(payload.uid);
  } catch (error) {
    if (
      error instanceof FirebaseAuthError &&
      error.code === "auth/user-not-found"
    ) {
      return { error: "User not found." };
    }
    throw error;
  }

  const nextRole = payload.role === "none" ? null : payload.role;
  const currentRole = accessRoleFromClaims(target.customClaims ?? {});
  if (target.uid === requester.uid && nextRole !== "admin") {
    return { error: "You cannot remove your own administrator access." };
  }
  if (
    currentRole === "admin" &&
    nextRole !== "admin" &&
    (await countAdministrators(auth)) <= 1
  ) {
    return { error: "At least one administrator must remain." };
  }
  if (currentRole === nextRole) return { status: "unchanged" };

  const customClaims = { ...target.customClaims };
  const currentSections = sectionsFromClaims(customClaims);
  if (nextRole && currentSections !== null) {
    const available = availableSections(nextRole);
    customClaims.allowedSections = currentSections.filter((section) =>
      available.includes(section),
    );
  } else {
    delete customClaims.allowedSections;
  }
  if (nextRole) {
    customClaims.role = nextRole;
    if (nextRole === "admin") {
      customClaims.admin = true;
    } else {
      delete customClaims.admin;
    }
  } else {
    delete customClaims.role;
    delete customClaims.admin;
  }
  await auth.setCustomUserClaims(target.uid, customClaims);

  try {
    await auth.revokeRefreshTokens(target.uid);
  } catch (error) {
    console.error("Access role changed, but sessions could not be revoked.", error);
    return {
      error:
        "Access was updated, but existing sessions could not be revoked. Contact an administrator.",
    };
  }
  return { status: "updated" };
}

export async function updateUserSections(
  payload: unknown,
): Promise<{ status?: "updated"; error?: string }> {
  const requester = await getAdministrator();
  if (!requester) return { error: "Administrator access required." };
  if (
    !isRecord(payload) ||
    typeof payload.uid !== "string" ||
    payload.uid.length === 0 ||
    payload.uid.length > 128 ||
    !Array.isArray(payload.sections) ||
    !payload.sections.every(isMenuSection) ||
    new Set(payload.sections).size !== payload.sections.length
  ) {
    return { error: "Invalid user or sections." };
  }
  if (payload.uid === requester.uid) {
    return { error: "You cannot change your own section access." };
  }

  const auth = getAdminAuth();
  let target;
  try {
    target = await auth.getUser(payload.uid);
  } catch (error) {
    if (error instanceof FirebaseAuthError && error.code === "auth/user-not-found") {
      return { error: "User not found." };
    }
    throw error;
  }

  const role = accessRoleFromClaims(target.customClaims ?? {});
  if (!role) return { error: "Assign a role before selecting sections." };
  const available = availableSections(role);
  if (!payload.sections.every((section) => available.includes(section))) {
    return { error: "Sections must be permitted by the user's role." };
  }

  await auth.setCustomUserClaims(target.uid, {
    ...target.customClaims,
    allowedSections: payload.sections,
  });
  try {
    await auth.revokeRefreshTokens(target.uid);
  } catch (error) {
    console.error("Section access changed, but sessions could not be revoked.", error);
    return {
      error:
        "Access was updated, but existing sessions could not be revoked. Contact an administrator.",
    };
  }
  return { status: "updated" };
}

export async function updateUserCallsign(
  payload: unknown,
): Promise<{ status?: "updated"; callsign?: string | null; error?: string }> {
  const requester = await getAdministrator();
  if (!requester) return { error: "Administrator access required." };
  if (
    !isRecord(payload) ||
    typeof payload.uid !== "string" ||
    payload.uid.length === 0 ||
    payload.uid.length > 128 ||
    typeof payload.callsign !== "string"
  ) {
    return { error: "Invalid user or callsign." };
  }

  const normalized = payload.callsign.trim();
  if (normalized.length > 64) {
    return { error: "Callsign must be 64 characters or fewer." };
  }

  const auth = getAdminAuth();
  let target;
  try {
    target = await auth.getUser(payload.uid);
  } catch (error) {
    if (error instanceof FirebaseAuthError && error.code === "auth/user-not-found") {
      return { error: "User not found." };
    }
    throw error;
  }

  const customClaims = { ...target.customClaims };
  if (normalized) {
    customClaims.callsign = normalized;
  } else {
    delete customClaims.callsign;
  }
  await auth.setCustomUserClaims(target.uid, customClaims);
  return { status: "updated", callsign: normalized || null };
}

async function countAdministrators(
  auth: ReturnType<typeof getAdminAuth>,
): Promise<number> {
  let count = 0;
  let pageToken: string | undefined;
  do {
    const result = await auth.listUsers(1000, pageToken);
    count += result.users.filter(
      (user) => accessRoleFromClaims(user.customClaims ?? {}) === "admin",
    ).length;
    pageToken = result.pageToken;
  } while (pageToken);
  return count;
}
