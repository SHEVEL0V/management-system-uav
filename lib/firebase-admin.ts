import "server-only";

import {
  applicationDefault,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const adminAppName = "aerosys-admin";

function getFirebaseAdminApp(): App {
  const existingApp = getApps().find((app) => app.name === adminAppName);
  if (existingApp) return existingApp;

  const projectId = process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) {
    throw new Error(
      "Не задано GOOGLE_CLOUD_PROJECT у .env.local.",
    );
  }

  return initializeApp(
    {
      credential: applicationDefault(),
      projectId,
    },
    adminAppName,
  );
}

export function getAdminFirestore() {
  const databaseId = process.env.FIRESTORE_DATABASE_ID;
  if (!databaseId) {
    throw new Error(
      "Не задано FIRESTORE_DATABASE_ID у .env.local.",
    );
  }

  return getFirestore(getFirebaseAdminApp(), databaseId);
}
