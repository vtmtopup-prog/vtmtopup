import { getAdminDb, ServerValue } from "@/lib/firebase-admin";

export interface WalletTxMeta {
  type: "credit" | "purchase" | "refund";
  orderId?: string;
  requestId?: string;
  note: string;
  userName?: string;
  userEmail?: string;
}

export async function creditWalletAtomic(
  userId: string,
  amount: number,
  idempotencyKey: string,
  meta: WalletTxMeta
): Promise<{ ok: boolean; duplicate: boolean; newBalance: number }> {
  const amt = Number(amount);
  if (!userId || !amt || amt <= 0) {
    throw new Error("Invalid userId or credit amount.");
  }

  const db = getAdminDb();
  const safeKey = idempotencyKey.replace(/[.#$\[\]\/]/g, "_");
  const ledgerRef = db.ref(`walletLedger/${safeKey}`);

  // Idempotency lock: guarantee each key credits at most once
  const lockTx = await ledgerRef.transaction((cur) => {
    if (cur === null) return { _probe: true };
    if (cur._probe) {
      return {
        userId,
        amount: amt,
        type: meta.type,
        createdAt: Date.now(),
      };
    }
    return; // Already processed -> abort
  });

  if (!lockTx.committed) {
    const snap = await db.ref(`users/${userId}/balance`).get();
    return { ok: true, duplicate: true, newBalance: Number(snap.val() || 0) };
  }

  const userRef = db.ref(`users/${userId}`);
  const balTx = await userRef.transaction((cur) => {
    if (cur === null) return { _probe: true };
    if (cur._probe) {
      return {
        id: userId,
        name: meta.userName || "Customer",
        email: meta.userEmail || "",
        balance: amt,
        diamonds: 0,
        lifetimeSpend: 0,
        rankTier: "Bronze",
        status: "Active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    }
    return {
      ...cur,
      balance: Number(cur.balance || 0) + amt,
      updatedAt: Date.now(),
    };
  });

  const newBalance = Number(balTx.snapshot.val()?.balance || amt);

  await db.ref("transactions").push({
    userId,
    user: meta.userName || "",
    userEmail: meta.userEmail || "",
    type: meta.type === "refund" ? "Wallet Refund" : "Wallet Credit",
    method: "Wallet",
    orderId: meta.orderId || "",
    requestId: meta.requestId || "",
    amount: amt,
    balanceAfter: newBalance,
    note: meta.note,
    status: "Completed",
    createdAt: ServerValue.TIMESTAMP,
  });

  return { ok: true, duplicate: false, newBalance };
}

export async function deductWalletAtomic(
  userId: string,
  amount: number,
  idempotencyKey: string,
  meta: Omit<WalletTxMeta, "type">
): Promise<{ ok: boolean; insufficient?: boolean; duplicate?: boolean; newBalance: number; existingOrderId?: string }> {
  const amt = Number(amount);
  if (!userId || !amt || amt <= 0) {
    throw new Error("Invalid userId or deduction amount.");
  }

  const db = getAdminDb();
  const safeKey = idempotencyKey.replace(/[.#$\[\]\/]/g, "_");
  const lockRef = db.ref(`walletLedger/${safeKey}`);

  const lockTx = await lockRef.transaction((cur) => {
    if (cur === null) return { _probe: true };
    if (cur._probe) {
      return { userId, amount: amt, type: "purchase", createdAt: Date.now() };
    }
    return;
  });

  if (!lockTx.committed) {
    const existing = lockTx.snapshot.val() || {};
    const balSnap = await db.ref(`users/${userId}/balance`).get();
    return {
      ok: true,
      duplicate: true,
      newBalance: Number(balSnap.val() || 0),
      existingOrderId: existing.orderId || "",
    };
  }

  let insufficient = false;
  const userRef = db.ref(`users/${userId}`);
  const balTx = await userRef.transaction((cur) => {
    if (cur === null) return { _probe: true };
    const currentBal = cur._probe ? 0 : Number(cur.balance || 0);
    if (currentBal < amt) {
      insufficient = true;
      return;
    }
    return {
      ...cur,
      balance: currentBal - amt,
      updatedAt: Date.now(),
    };
  });

  if (insufficient || !balTx.committed) {
    // Release idempotency lock since no deduction happened
    await lockRef.remove();
    const balSnap = await db.ref(`users/${userId}/balance`).get();
    return { ok: false, insufficient: true, newBalance: Number(balSnap.val() || 0) };
  }

  const newBalance = Number(balTx.snapshot.val()?.balance || 0);

  await db.ref("transactions").push({
    userId,
    user: meta.userName || "",
    userEmail: meta.userEmail || "",
    type: "Wallet Purchase",
    method: "Wallet",
    orderId: meta.orderId || "",
    amount: amt,
    balanceAfter: newBalance,
    note: meta.note,
    status: "Completed",
    createdAt: ServerValue.TIMESTAMP,
  });

  return { ok: true, newBalance };
}

export async function refundWalletAtomic(
  userId: string,
  amount: number,
  orderId: string,
  reason: string
): Promise<{ ok: boolean; duplicate: boolean; newBalance: number }> {
  if (!userId || !orderId || !amount || amount <= 0) {
    return { ok: false, duplicate: false, newBalance: 0 };
  }

  const res = await creditWalletAtomic(userId, amount, `refund_${orderId}`, {
    type: "refund",
    orderId,
    note: `Refund for order ${orderId}: ${reason}`,
  });

  if (!res.duplicate) {
    const db = getAdminDb();
    await db.ref(`orders/${orderId}`).update({
      paymentStatus: "Refunded",
      refundedAt: ServerValue.TIMESTAMP,
      updatedAt: ServerValue.TIMESTAMP,
    });
  }

  return res;
}
