import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [uid, ...extraArgs] = process.argv.slice(2);
const projectId = process.env.GOOGLE_CLOUD_PROJECT;

if (!uid || extraArgs.length > 0 || !projectId) {
  console.error(
    "Usage: GOOGLE_CLOUD_PROJECT=<project-id> bun scripts/grant-admin.mjs <firebase-auth-uid>",
  );
  process.exitCode = 1;
} else {
  const app = initializeApp({
    credential: applicationDefault(),
    projectId,
  });
  const auth = getAuth(app);
  const user = await auth.getUser(uid);

  await auth.setCustomUserClaims(uid, {
    ...user.customClaims,
    role: "admin",
    admin: true,
  });
  await auth.revokeRefreshTokens(uid);

  console.log(`Granted admin access and revoked sessions for Firebase Auth UID ${uid}.`);
}
