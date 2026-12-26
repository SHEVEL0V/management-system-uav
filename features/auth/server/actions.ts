"use server";

import { cookies } from "next/headers";
import { accessRoleFromClaims } from "@/features/auth/access-control";
import {
  isInvalidFirebaseCredentialError,
  SESSION_COOKIE_NAME,
} from "@/features/auth/server/session";
import { getAdminAuth } from "@/lib/firebase-admin";

const maxRecentSignInAgeSeconds = 5 * 60;
const rememberedSessionDurationMs = 5 * 24 * 60 * 60 * 1000;
const temporarySessionDurationMs = 12 * 60 * 60 * 1000;

type SessionActionResult =
  | { status: "ok" }
  | { error: string; status: number };

export async function createServerSession(
  token: unknown,
  rememberMe: unknown,
): Promise<SessionActionResult> {
  if (
    typeof token !== "string" ||
    token.length === 0 ||
    token.length > 8192
  ) {
    return { error: "Invalid ID token.", status: 400 };
  }

  const auth = getAdminAuth();
  let decodedToken;
  try {
    decodedToken = await auth.verifyIdToken(token, true);
  } catch (error) {
    if (isInvalidFirebaseCredentialError(error)) {
      return { error: "Authentication required.", status: 401 };
    }
    throw error;
  }

  if (!accessRoleFromClaims(decodedToken)) {
    return { error: "Access has not been assigned.", status: 403 };
  }

  const nowSeconds = Date.now() / 1000;
  const authAgeSeconds = nowSeconds - decodedToken.auth_time;
  if (
    !Number.isFinite(decodedToken.auth_time) ||
    authAgeSeconds < 0 ||
    authAgeSeconds > maxRecentSignInAgeSeconds
  ) {
    return { error: "Recent sign-in required.", status: 401 };
  }

  const expiresIn =
    rememberMe === true
      ? rememberedSessionDurationMs
      : temporarySessionDurationMs;

  let sessionCookie: string;
  try {
    sessionCookie = await auth.createSessionCookie(token, { expiresIn });
  } catch (error) {
    if (isInvalidFirebaseCredentialError(error)) {
      return { error: "Authentication required.", status: 401 };
    }
    throw error;
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, sessionCookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(rememberMe === true
      ? { maxAge: Math.floor(expiresIn / 1000) }
      : {}),
  });

  return { status: "ok" };
}

export async function clearServerSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
