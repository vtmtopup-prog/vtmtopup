// src/lib/admin-api.js
// Authenticated client helper for calling protected /api/admin/* endpoints

import { auth } from "@/lib/firebase";

export async function adminFetch(path, options = {}) {
  const user = auth?.currentUser;
  const token = user ? await user.getIdToken() : "";

  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
}
