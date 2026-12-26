import { cookies } from "next/headers";
import { getAdminAuth } from "@/lib/firebase-admin";
import {
  isInvalidFirebaseCredentialError,
  SESSION_COOKIE_NAME,
} from "@/lib/session";

const maxRecentSignInAgeSeconds = 5 * 60;
const rememberedSessionDurationMs = 5 * 24 * 60 * 60 * 1000;
const temporarySessionDurationMs = 12 * 60 * 60 * 1000;

function jsonResponse(body: { error: string }, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;

  try {
    const originUrl = new URL(origin);
    const sameHost = originUrl.host.toLowerCase() === host.toLowerCase();
    const secureOrigin = originUrl.protocol === "https:";
    const localDevelopmentOrigin =
      process.env.NODE_ENV !== "production" &&
      originUrl.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(originUrl.hostname);

    return sameHost && (secureOrigin || localDevelopmentOrigin);
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) {
    return jsonResponse({ error: "Unauthorized request." }, 403);
  }

  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return jsonResponse({ error: "Expected JSON request body." }, 415);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  if (!isRecord(payload)) {
    return jsonResponse({ error: "Invalid request body." }, 400);
  }

  const idToken = payload.idToken;
  if (
    typeof idToken !== "string" ||
    idToken.length === 0 ||
    idToken.length > 8192
  ) {
    return jsonResponse({ error: "Invalid ID token." }, 400);
  }

  const auth = getAdminAuth();
  let decodedToken;
  try {
    decodedToken = await auth.verifyIdToken(idToken, true);
  } catch (error) {
    if (isInvalidFirebaseCredentialError(error)) {
      return jsonResponse({ error: "Authentication required." }, 401);
    }
    throw error;
  }

  if (decodedToken.admin !== true) {
    return jsonResponse({ error: "Administrator access required." }, 403);
  }

  const nowSeconds = Date.now() / 1000;
  const authAgeSeconds = nowSeconds - decodedToken.auth_time;
  if (
    !Number.isFinite(decodedToken.auth_time) ||
    authAgeSeconds < 0 ||
    authAgeSeconds > maxRecentSignInAgeSeconds
  ) {
    return jsonResponse({ error: "Recent sign-in required." }, 401);
  }

  const rememberMe = payload.rememberMe === true;
  const expiresIn = rememberMe
    ? rememberedSessionDurationMs
    : temporarySessionDurationMs;

  let sessionCookie: string;
  try {
    sessionCookie = await auth.createSessionCookie(idToken, { expiresIn });
  } catch (error) {
    if (isInvalidFirebaseCredentialError(error)) {
      return jsonResponse({ error: "Authentication required." }, 401);
    }
    throw error;
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, sessionCookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(rememberMe ? { maxAge: Math.floor(expiresIn / 1000) } : {}),
  });

  return Response.json(
    { status: "ok" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) {
    return jsonResponse({ error: "Unauthorized request." }, 403);
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
