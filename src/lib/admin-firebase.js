// src/lib/admin-firebase.js
// 100% Real-time Firebase Realtime Database (RTDB) service layer

import {
  ref,
  push,
  set,
  update,
  remove,
  query,
  orderByChild,
  limitToLast,
  onValue,
  runTransaction,
  serverTimestamp,
} from "firebase/database";
import { db, isFirebaseConfigured } from "./firebase";

export const RTDB_PATHS = {
  USERS: "users",
  ORDERS: "orders",
  ADD_MONEY_REQUESTS: "addMoneyRequests",
  PRODUCTS: "products",
  CATEGORIES: "categories",
  HOME_OFFERS: "offers",
  DIAMOND_PACKAGES: "diamondPackages",
  VOUCHERS: "vouchers",
  STOCK: "stock",
  TRANSACTIONS: "transactions",
  ACTIVITIES: "activityLogs",
  SITE_SETTINGS: "siteSettings/config",
  ADMINS: "admins",
};

function assertDb() {
  if (!isFirebaseConfigured || !db) {
    throw new Error(
      "Firebase Realtime Database is not configured. Add your NEXT_PUBLIC_FIREBASE_* keys to .env.local."
    );
  }
}

function mapSnapshotToArray(snapshot, reverse = false) {
  if (!snapshot.exists()) return [];
  const items = [];
  snapshot.forEach((child) => {
    items.push({ id: child.key, ...child.val() });
  });
  return reverse ? items.reverse() : items;
}

function subscribeList(path, constraints, onData, onError, reverse = false) {
  if (!isFirebaseConfigured || !db) {
    onError?.(new Error("Firebase RTDB is not configured."));
    onData([]);
    return () => {};
  }

  const baseRef = ref(db, path);
  const q = constraints.length > 0 ? query(baseRef, ...constraints) : baseRef;

  return onValue(
    q,
    (snapshot) => {
      onData(mapSnapshotToArray(snapshot, reverse));
    },
    (error) => {
      console.error(`RTDB [${path}] subscription error:`, error);
      onError?.(error);
    }
  );
}

// ─── Audit Logs (activityLogs) ─────────────────────────────────────────────
export async function logActivity(adminName, action, details) {
  assertDb();
  const newRef = push(ref(db, RTDB_PATHS.ACTIVITIES));
  await set(newRef, {
    adminName: adminName || "Admin",
    action,
    title: action,
    details,
    desc: details,
    timestamp: serverTimestamp(),
  });
}

export function subscribeToActivities(onData, onError) {
  return subscribeList(
    RTDB_PATHS.ACTIVITIES,
    [orderByChild("timestamp"), limitToLast(100)],
    onData,
    onError,
    true
  );
}

// ─── Orders ────────────────────────────────────────────────────────────────
export function subscribeToOrders(onData, onError) {
  return subscribeList(
    RTDB_PATHS.ORDERS,
    [orderByChild("createdAt"), limitToLast(200)],
    onData,
    onError,
    true
  );
}

export async function updateOrderStatus(orderId, status, adminName = "Admin") {
  assertDb();
  await update(ref(db, `${RTDB_PATHS.ORDERS}/${orderId}`), {
    status,
    updatedAt: serverTimestamp(),
  });
  await logActivity(adminName, "ORDER_STATUS_UPDATE", `Order ${orderId} updated to ${status}`);
}

// ─── Users ─────────────────────────────────────────────────────────────────
export function subscribeToUsers(onData, onError) {
  return subscribeList(RTDB_PATHS.USERS, [], onData, onError, false);
}

export async function toggleUserStatus(userId, currentStatus, adminName = "Admin") {
  assertDb();
  const nextStatus = currentStatus === "Active" ? "Banned" : "Active";
  await update(ref(db, `${RTDB_PATHS.USERS}/${userId}`), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  await logActivity(adminName, "USER_STATUS_CHANGE", `User ${userId} set to ${nextStatus}`);
}

export async function adjustUserBalance(userId, amount, type = "add", adminName = "Admin") {
  assertDb();
  const delta = type === "add" ? Math.abs(Number(amount)) : -Math.abs(Number(amount));
  const balRef = ref(db, `${RTDB_PATHS.USERS}/${userId}/balance`);
  await runTransaction(balRef, (current) => {
    const next = Number(current || 0) + delta;
    return next < 0 ? 0 : next;
  });
  await update(ref(db, `${RTDB_PATHS.USERS}/${userId}`), { updatedAt: serverTimestamp() });
  await logActivity(adminName, "BALANCE_ADJUST", `User ${userId} ${type} ৳${amount}`);
}

export async function adjustUserDiamonds(userId, amount, type = "add", adminName = "Admin") {
  assertDb();
  const delta = type === "add" ? Math.abs(Number(amount)) : -Math.abs(Number(amount));
  const diamRef = ref(db, `${RTDB_PATHS.USERS}/${userId}/diamonds`);
  await runTransaction(diamRef, (current) => {
    const next = Number(current || 0) + delta;
    return next < 0 ? 0 : next;
  });
  await update(ref(db, `${RTDB_PATHS.USERS}/${userId}`), { updatedAt: serverTimestamp() });
  await logActivity(adminName, "DIAMOND_ADJUST", `User ${userId} ${type} ${amount} diamonds`);
}

// ─── Add Money Requests ────────────────────────────────────────────────────
export function subscribeToAddMoneyRequests(onData, onError) {
  return subscribeList(
    RTDB_PATHS.ADD_MONEY_REQUESTS,
    [orderByChild("createdAt"), limitToLast(100)],
    onData,
    onError,
    true
  );
}

export async function approveAddMoneyRequest(requestId, userId, amount, adminName = "Admin") {
  assertDb();
  await update(ref(db, `${RTDB_PATHS.ADD_MONEY_REQUESTS}/${requestId}`), {
    status: "Approved",
    updatedAt: serverTimestamp(),
  });
  if (userId) {
    const balRef = ref(db, `${RTDB_PATHS.USERS}/${userId}/balance`);
    await runTransaction(balRef, (current) => Number(current || 0) + Number(amount));
  }
  await logActivity(adminName, "ADD_MONEY_APPROVE", `Approved ৳${amount} for request ${requestId}`);
}

export async function rejectAddMoneyRequest(requestId, reason = "Rejected by admin", adminName = "Admin") {
  assertDb();
  await update(ref(db, `${RTDB_PATHS.ADD_MONEY_REQUESTS}/${requestId}`), {
    status: "Rejected",
    reason,
    updatedAt: serverTimestamp(),
  });
  await logActivity(adminName, "ADD_MONEY_REJECT", `Rejected request ${requestId}: ${reason}`);
}

// ─── Products Catalog ──────────────────────────────────────────────────────
export function subscribeToProducts(onData, onError) {
  return subscribeList(RTDB_PATHS.PRODUCTS, [orderByChild("name")], onData, onError, false);
}

export async function addProduct(data, adminName = "Admin") {
  assertDb();
  const newRef = push(ref(db, RTDB_PATHS.PRODUCTS));
  await set(newRef, {
    name: data.name,
    slug: data.slug,
    category: data.category || "Game / Top up",
    image: data.image || "",
    status: data.status || "Active",
    rechargeOptions: data.rechargeOptions || [],
    createdAt: serverTimestamp(),
  });
  await logActivity(adminName, "PRODUCT_CREATE", `Created product "${data.name}"`);
  return newRef;
}

export async function updateProduct(productId, updates, adminName = "Admin") {
  assertDb();
  await update(ref(db, `${RTDB_PATHS.PRODUCTS}/${productId}`), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
  await logActivity(adminName, "PRODUCT_UPDATE", `Updated product ${productId}`);
}

export async function deleteProduct(productId, adminName = "Admin") {
  assertDb();
  await remove(ref(db, `${RTDB_PATHS.PRODUCTS}/${productId}`));
  await logActivity(adminName, "PRODUCT_DELETE", `Deleted product ${productId}`);
}

// ─── Home Offers ───────────────────────────────────────────────────────────
export function subscribeToHomeOffers(onData, onError) {
  return subscribeList(RTDB_PATHS.HOME_OFFERS, [], onData, onError, false);
}

export async function addHomeOffer(data, adminName = "Admin") {
  assertDb();
  const newRef = push(ref(db, RTDB_PATHS.HOME_OFFERS));
  await set(newRef, {
    title: data.title,
    slug: data.slug,
    image: data.image || "",
    visible: data.visible !== false,
    createdAt: serverTimestamp(),
  });
  await logActivity(adminName, "OFFER_CREATE", `Created home offer "${data.title}"`);
  return newRef;
}

export async function updateHomeOffer(offerId, updates, adminName = "Admin") {
  assertDb();
  await update(ref(db, `${RTDB_PATHS.HOME_OFFERS}/${offerId}`), updates);
  await logActivity(adminName, "OFFER_UPDATE", `Updated home offer ${offerId}`);
}

export async function deleteHomeOffer(offerId, adminName = "Admin") {
  assertDb();
  await remove(ref(db, `${RTDB_PATHS.HOME_OFFERS}/${offerId}`));
  await logActivity(adminName, "OFFER_DELETE", `Deleted home offer ${offerId}`);
}

// ─── Diamond Packages ──────────────────────────────────────────────────────
export function subscribeToDiamondPackages(onData, onError) {
  return subscribeList(RTDB_PATHS.DIAMOND_PACKAGES, [], onData, onError, false);
}

export async function addDiamondPackage(data, adminName = "Admin") {
  assertDb();
  const newRef = push(ref(db, RTDB_PATHS.DIAMOND_PACKAGES));
  await set(newRef, {
    name: data.name,
    price: Number(data.price),
    stock: data.stock || "Unlimited",
    createdAt: serverTimestamp(),
  });
  await logActivity(adminName, "PACKAGE_CREATE", `Added diamond package "${data.name}"`);
  return newRef;
}

export async function deleteDiamondPackage(packageId, adminName = "Admin") {
  assertDb();
  await remove(ref(db, `${RTDB_PATHS.DIAMOND_PACKAGES}/${packageId}`));
  await logActivity(adminName, "PACKAGE_DELETE", `Deleted diamond package ${packageId}`);
}

// ─── UniPin Vouchers ───────────────────────────────────────────────────────
export function subscribeToVouchers(onData, onError) {
  return subscribeList(RTDB_PATHS.VOUCHERS, [], onData, onError, false);
}

export async function addVoucher(data, adminName = "Admin") {
  assertDb();
  const newRef = push(ref(db, RTDB_PATHS.VOUCHERS));
  await set(newRef, {
    code: data.code,
    pin: data.pin,
    status: data.status || "Available",
    createdAt: serverTimestamp(),
  });
  await logActivity(adminName, "VOUCHER_ADD", `Added UniPin voucher ${data.code}`);
  return newRef;
}

export async function deleteVoucher(voucherId, adminName = "Admin") {
  assertDb();
  await remove(ref(db, `${RTDB_PATHS.VOUCHERS}/${voucherId}`));
  await logActivity(adminName, "VOUCHER_DELETE", `Deleted voucher ${voucherId}`);
}

// ─── Transactions ──────────────────────────────────────────────────────────
export function subscribeToTransactions(onData, onError) {
  return subscribeList(
    RTDB_PATHS.TRANSACTIONS,
    [orderByChild("createdAt"), limitToLast(200)],
    onData,
    onError,
    true
  );
}

// ─── Site Settings ─────────────────────────────────────────────────────────
export function subscribeToSiteSettings(onData, onError) {
  if (!isFirebaseConfigured || !db) {
    onError?.(new Error("Firebase RTDB is not configured."));
    onData(null);
    return () => {};
  }
  return onValue(
    ref(db, RTDB_PATHS.SITE_SETTINGS),
    (snap) => {
      onData(snap.exists() ? { id: snap.key, ...snap.val() } : null);
    },
    (error) => {
      console.error("RTDB [siteSettings] error:", error);
      onError?.(error);
    }
  );
}

export async function saveSiteSettings(data, adminName = "Admin") {
  assertDb();
  await update(ref(db, RTDB_PATHS.SITE_SETTINGS), {
    ...data,
    updatedAt: serverTimestamp(),
  });
  await logActivity(adminName, "SETTINGS_UPDATE", "Updated site & gateway settings");
}

// ─── Admin Staff ───────────────────────────────────────────────────────────
export function subscribeToAdmins(onData, onError) {
  return subscribeList(RTDB_PATHS.ADMINS, [], onData, onError, false);
}

export async function addAdminStaff(data, adminName = "Admin") {
  assertDb();
  const newRef = push(ref(db, RTDB_PATHS.ADMINS));
  await set(newRef, {
    name: data.name,
    email: data.email,
    role: data.role || "Staff",
    permissions: data.permissions || [],
    status: "Active",
    createdAt: serverTimestamp(),
  });
  await logActivity(adminName, "ADMIN_ADD", `Added admin staff ${data.email}`);
  return newRef;
}

export async function deleteAdminStaff(adminId, adminName = "Admin") {
  assertDb();
  await remove(ref(db, `${RTDB_PATHS.ADMINS}/${adminId}`));
  await logActivity(adminName, "ADMIN_REMOVE", `Removed admin staff ${adminId}`);
}
