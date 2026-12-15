// src/lib/firebase.js
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getDatabase } from "firebase/database";

const rawApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

export const RTDB_URL =
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ||
  "https://vtm-topup-default-rtdb.asia-southeast1.firebasedatabase.app/";

// Check if a real key has been configured (not empty, not undefined, not default placeholder)
export const isFirebaseConfigured = Boolean(
  rawApiKey &&
    rawApiKey !== "YOUR_FIREBASE_API_KEY" &&
    rawApiKey.trim().length > 10
);

const firebaseConfig = {
  apiKey: isFirebaseConfigured
    ? rawApiKey
    : "AIzaSyDummyKeyForLocalPreview1234567890",
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "vtm-topup.firebaseapp.com",
  databaseURL: RTDB_URL,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "vtm-topup",
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "vtm-topup.appspot.com",
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "1234567890",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:1234567890:web:abcdef",
};

let app = null;
let auth = null;
let db = null;
let googleProvider = null;

try {
  app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
  auth = getAuth(app);
  db = getDatabase(app, RTDB_URL);
  googleProvider = new GoogleAuthProvider();
} catch (err) {
  console.warn(
    "Firebase initialization warning (running in preview mode):",
    err.message
  );
}

export { app, auth, db, googleProvider };
