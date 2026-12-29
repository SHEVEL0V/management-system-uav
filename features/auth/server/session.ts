import "server-only";

import { FirebaseAuthError } from "firebase-admin/auth";
import { io } from "next/cache";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accessRoleFromClaims,
  callsignFromClaims,
  hasPermission,
  sectionsFromClaims,
  type Permission,
} from "@/features/auth/access-control";
import { getAdminAuth } from "@/lib/firebase-admin";
import type { SessionUser } from "@/features/auth/types";

export type { SessionUser } from "@/features/auth/types";

export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production"
    ? "__Host-aerosys-session"
    : "aerosys-session";

const invalidFirebaseCredentialCodes = new Set([
  "auth/argument-error",
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/invalid-id-token",
  "auth/invalid-session-cookie",
  "auth/session-cookie-expired",
  "auth/session-cookie-revoked",
  "auth/user-disabled",
  "auth/user-not-found",
]);

export function isInvalidFirebaseCredentialError(
  error: unknown,
): error is FirebaseAuthError {
  return (
    error instanceof FirebaseAuthError &&
    invalidFirebaseCredentialCodes.has(error.code)
  );
}

export const getCurrentUser = cache(
  async (): Promise<SessionUser | null> => {
    const sessionCookie = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
    if (!sessionCookie) return null;

    try {
      await io();
      const decoded = await getAdminAuth().verifySessionCookie(
        sessionCookie,
        true,
      );
      const account = await getAdminAuth().getUser(decoded.uid);
      const claims = account.customClaims ?? {};
      const role = accessRoleFromClaims(claims);
      if (!role) return null;

      return {
        uid: decoded.uid,
        email: typeof decoded.email === "string" ? decoded.email : null,
        displayName: typeof decoded.name === "string" ? decoded.name : null,
        callsign: callsignFromClaims(claims),
        role,
        allowedSections: sectionsFromClaims(claims),
      };
    } catch (error) {
      if (isInvalidFirebaseCredentialError(error)) return null;
      throw error;
    }
  },
);

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  return user;
}

export async function requirePermission(
  permission: Permission,
): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) redirect("/dashboard");
  return user;
}
