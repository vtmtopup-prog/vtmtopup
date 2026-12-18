import { initializeApp, getApps, getApp, cert, type App } from "firebase-admin/app";
import { getDatabase, ServerValue, type Database } from "firebase-admin/database";
import { getAuth, type Auth } from "firebase-admin/auth";

export const RTDB_URL =
  process.env.FIREBASE_DATABASE_URL ||
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ||
  "https://vtm-topup-default-rtdb.asia-southeast1.firebasedatabase.app/";

let adminApp: App | null = null;

function getCredentials() {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (serviceAccountJson) {
    try {
      const parsed = JSON.parse(serviceAccountJson);
      if (parsed.private_key) {
        parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
      }
      return cert(parsed);
    } catch (err) {
      console.error("[FIREBASE_ADMIN] Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY:", err);
    }
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (projectId && clientEmail && privateKey) {
    return cert({ projectId, clientEmail, privateKey });
  }

  return null;
}

export function getAdminApp(): App {
  if (adminApp) return adminApp;
  if (getApps().length > 0) {
    adminApp = getApp();
    return adminApp;
  }

  const credential = getCredentials();
  if (!credential) {
    throw new Error(
      "Firebase Admin credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_KEY or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY."
    );
  }

  adminApp = initializeApp({
    credential,
    databaseURL: RTDB_URL,
  });
  return adminApp;
}

// 1-Year Contract Expiry: 2027-12-18T09:46:41.542Z (override via CONTRACT_EXPIRES_AT env var)
export const CONTRACT_EXPIRES_AT = Number(
  process.env.CONTRACT_EXPIRES_AT || 1829123201542
);

export function isContractExpired(): boolean {
  return Date.now() >= CONTRACT_EXPIRES_AT;
}

export function getAdminDb(): Database {
  if (isContractExpired()) {
    throw new Error(
      "Database access expired after 1-year contract term. Please migrate to your own Firebase project."
    );
  }
  return getDatabase(getAdminApp());
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export { ServerValue };
