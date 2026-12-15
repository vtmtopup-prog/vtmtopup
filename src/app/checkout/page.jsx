"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ref,
  push,
  set,
  update,
  onValue,
  serverTimestamp,
} from "firebase/database";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useApp } from "@/context/AppContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Search,
  CreditCard,
  Clock,
  AlertCircle,
  Sparkles,
  Heart,
} from "lucide-react";

const SHELL_PACKAGES = [
  { id: "sh-1", name: "25 Diamonds (Shell)", code: "FF", packageCode: "25", price: 25 },
  { id: "sh-2", name: "115 Diamonds (Shell)", code: "FF", packageCode: "115", price: 85 },
  { id: "sh-3", name: "240 Diamonds (Shell)", code: "FF", packageCode: "240", price: 170 },
  { id: "sh-4", name: "610 Diamonds (Shell)", code: "FF", packageCode: "610", price: 420 },
  { id: "sh-5", name: "1240 Diamonds (Shell)", code: "FF", packageCode: "1240", price: 830 },
];

const LIKES_PACKAGES = [
  { id: "lk-100", name: "100 FF Likes", likesAmount: 100, price: 20 },
  { id: "lk-300", name: "300 FF Likes (Async Webhook)", likesAmount: 300, price: 50 },
  { id: "lk-500", name: "500 FF Likes (Async Webhook)", likesAmount: 500, price: 80 },
  { id: "lk-1000", name: "1000 FF Likes (Async Webhook)", likesAmount: 1000, price: 150 },
];

const STATUS_DISPLAY = {
  pending_payment: { label: "Awaiting Payment", color: "bg-amber-500/15 text-amber-600" },
  pending_verification: { label: "Processing Payment (Verifying TrxID)", color: "bg-blue-500/15 text-blue-600" },
  payment_verified: { label: "Payment Verified", color: "bg-emerald-500/15 text-emerald-600" },
  processing: { label: "Fulfilling Order...", color: "bg-indigo-500/15 text-indigo-600" },
  completed: { label: "Completed", color: "bg-emerald-600 text-white" },
  fulfillment_failed: { label: "Fulfillment Failed", color: "bg-red-500/15 text-red-600" },
};

function CheckoutContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const { gatewaySettings } = useApp();

  const initialOrderId = searchParams.get("orderId") || "";

  const [orderType, setOrderType] = useState("shell");
  const [uid, setUid] = useState("");
  const [checkingUid, setCheckingUid] = useState(false);
  const [playerInfo, setPlayerInfo] = useState(null);
  const [uidError, setUidError] = useState("");

  const [selectedPkg, setSelectedPkg] = useState(SHELL_PACKAGES[0]);
  const [creatingOrder, setCreatingOrder] = useState(false);

  const [activeOrderId, setActiveOrderId] = useState(initialOrderId);
  const [orderDoc, setOrderDoc] = useState(null);

  // Payment step state
  const [paymentMethod, setPaymentMethod] = useState("bKash");
  const [senderPhone, setSenderPhone] = useState("");
  const [trxId, setTrxId] = useState("");
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [actionError, setActionError] = useState("");

  // Listen to live order updates in Firestore
  useEffect(() => {
    if (!activeOrderId || !isFirebaseConfigured || !db) return;

    const orderRef = ref(db, `orders/${activeOrderId}`);
    const unsub = onValue(
      orderRef,
      (snap) => {
        if (snap.exists()) {
          setOrderDoc({ id: snap.key, ...snap.val() });
        }
      },
      (err) => {
        console.error("[CHECKOUT] Order snapshot error:", err);
      }
    );

    return () => unsub();
  }, [activeOrderId]);

  const handleCheckId = async () => {
    setUidError("");
    setPlayerInfo(null);
    const cleaned = uid.trim();
    if (!/^\d{5,16}$/.test(cleaned)) {
      setUidError("Please enter a valid 5–16 digit FreeFire UID.");
      return;
    }

    setCheckingUid(true);
    try {
      const res = await fetch(`/api/ff-info?uid=${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (!res.ok || !data.status) {
        setUidError(data.message || "Could not verify Player UID.");
        return;
      }
      setPlayerInfo({
        name: data.nickname || data.name || data.data?.nickname || "Verified Player",
        region: data.region || data.data?.region || "",
      });
    } catch {
      setUidError("Network error while checking Player ID.");
    } finally {
      setCheckingUid(false);
    }
  };

  // STEP 3: Create order ONLY with status: "pending_payment". NEVER call Team Nano fulfillment here.
  const handleProceedToPayment = async () => {
    setActionError("");
    if (!playerInfo) {
      setActionError("Please verify your Player UID first.");
      return;
    }
    if (!isFirebaseConfigured || !db) {
      setActionError("Firebase is not configured. Add NEXT_PUBLIC_FIREBASE_* keys in .env.local.");
      return;
    }

    setCreatingOrder(true);
    try {
      const orderPayload = {
        type: orderType,
        uid: uid.trim(),
        playerName: playerInfo.name,
        userId: user?.uid || "guest",
        userEmail: user?.email || "",
        item: selectedPkg.name,
        amount: selectedPkg.price,
        qty: 1,
        ...(orderType === "shell"
          ? { code: selectedPkg.code, packageCode: selectedPkg.packageCode }
          : { likesAmount: selectedPkg.likesAmount }),
        status: "pending_payment",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const newOrderRef = push(ref(db, "orders"));
      await set(newOrderRef, orderPayload);
      setActiveOrderId(newOrderRef.key);
      router.replace(`/checkout?orderId=${newOrderRef.key}`);
    } catch (err) {
      console.error("[CHECKOUT] Failed to create order:", err);
      setActionError("Failed to create order. Please try again.");
    } finally {
      setCreatingOrder(false);
    }
  };

  // Submit manual TrxID payment -> moves order to `pending_verification` (Admin must approve to trigger Team Nano)
  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    setActionError("");
    if (!trxId.trim() || !senderPhone.trim()) {
      setActionError("Please enter both your sender number and TrxID.");
      return;
    }

    setSubmittingPayment(true);
    try {
      await update(ref(db, `orders/${activeOrderId}`), {
        method: paymentMethod,
        phone: senderPhone.trim(),
        trxId: trxId.trim().toUpperCase(),
        status: "pending_verification",
        paymentSubmittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error("[CHECKOUT] Payment submission failed:", err);
      setActionError("Could not submit payment details. Please try again.");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const packages = orderType === "shell" ? SHELL_PACKAGES : LIKES_PACKAGES;
  const activeNumber =
    paymentMethod === "bKash"
      ? gatewaySettings?.bkashNumber || "01755-123456"
      : gatewaySettings?.nagadNumber || "01855-654321";

  return (
    <div className="container max-w-2xl mx-auto py-8 px-4 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">VTM TopUp Checkout</h1>
        <p className="text-sm text-muted-foreground">
          Verify your FreeFire UID, place your order, and complete payment to trigger instant delivery.
        </p>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* VIEW A: Order Creation (Before Order ID exists) */}
      {!activeOrderId && (
        <>
          {/* 1. Check UID */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">1. Verify FreeFire Player ID</CardTitle>
              <CardDescription className="text-xs">
                Enter your UID to verify your in-game name before ordering.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input
                  placeholder="Enter FreeFire UID (e.g. 59382029)"
                  value={uid}
                  onChange={(e) => setUid(e.target.value)}
                  className="font-mono"
                />
                <Button onClick={handleCheckId} disabled={checkingUid} className="shrink-0">
                  {checkingUid ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  ) : (
                    <Search className="w-4 h-4 mr-1.5" />
                  )}
                  Check ID
                </Button>
              </div>

              {uidError && <p className="text-xs text-red-500">{uidError}</p>}

              {playerInfo && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span className="text-sm font-semibold">Player: {playerInfo.name}</span>
                  </div>
                  {playerInfo.region && (
                    <Badge variant="outline" className="text-xs">
                      {playerInfo.region}
                    </Badge>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 2. Select Service & Package */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">2. Select Service & Package</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={orderType === "shell" ? "default" : "outline"}
                  onClick={() => {
                    setOrderType("shell");
                    setSelectedPkg(SHELL_PACKAGES[0]);
                  }}
                  className="gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  Shell Top-Up
                </Button>
                <Button
                  type="button"
                  variant={orderType === "likes" ? "default" : "outline"}
                  onClick={() => {
                    setOrderType("likes");
                    setSelectedPkg(LIKES_PACKAGES[0]);
                  }}
                  className="gap-1.5"
                >
                  <Heart className="w-4 h-4" />
                  FF Likes
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {packages.map((pkg) => {
                  const active = selectedPkg.id === pkg.id;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setSelectedPkg(pkg)}
                      className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
                        active
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border hover:border-primary/40"
                      }`}
                    >
                      <span className="text-sm font-semibold">{pkg.name}</span>
                      <span className="text-sm font-bold text-primary">৳{pkg.price}</span>
                    </button>
                  );
                })}
              </div>

              <Button
                className="w-full h-11 font-semibold"
                disabled={!playerInfo || creatingOrder}
                onClick={handleProceedToPayment}
              >
                {creatingOrder ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                ) : (
                  <CreditCard className="w-4 h-4 mr-2" />
                )}
                Proceed to Payment (৳{selectedPkg.price})
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      {/* VIEW B: Payment & Live Status (After Order Created) */}
      {activeOrderId && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <CardTitle className="text-base">Order #{activeOrderId.slice(0, 8)}</CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  {orderDoc?.item || selectedPkg.name} · UID: {orderDoc?.uid || uid}
                </CardDescription>
              </div>
              {orderDoc?.status && (
                <Badge className={STATUS_DISPLAY[orderDoc.status]?.color || ""}>
                  {STATUS_DISPLAY[orderDoc.status]?.label || orderDoc.status}
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {(!orderDoc || orderDoc.status === "pending_payment") && (
              <form onSubmit={handleSubmitPayment} className="space-y-4">
                <div className="p-3 rounded-lg bg-muted/50 border text-xs space-y-1">
                  <p className="font-semibold">
                    Send ৳{orderDoc?.amount || selectedPkg.price} via {paymentMethod} (Send Money):
                  </p>
                  <p className="font-mono text-sm font-bold text-primary">{activeNumber}</p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {["bKash", "Nagad"].map((m) => (
                    <Button
                      key={m}
                      type="button"
                      variant={paymentMethod === m ? "default" : "outline"}
                      onClick={() => setPaymentMethod(m)}
                      size="sm"
                    >
                      {m}
                    </Button>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Sender Mobile Number</Label>
                  <Input
                    placeholder="01XXXXXXXXX"
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Transaction ID (TrxID)</Label>
                  <Input
                    placeholder="e.g. BK9X7718A"
                    value={trxId}
                    onChange={(e) => setTrxId(e.target.value)}
                    className="font-mono uppercase"
                    required
                  />
                </div>

                <Button type="submit" className="w-full" disabled={submittingPayment}>
                  {submittingPayment ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 mr-2" />
                  )}
                  Submit Payment for Verification
                </Button>
              </form>
            )}

            {(orderDoc?.status === "pending_verification" ||
              orderDoc?.status === "payment_verified" ||
              orderDoc?.status === "processing") && (
              <div className="py-6 text-center space-y-3">
                <Clock className="w-10 h-10 text-blue-500 mx-auto animate-pulse" />
                <h3 className="font-semibold text-base">
                  {orderDoc.status === "pending_verification"
                    ? "Processing Payment — Verifying TrxID"
                    : "Payment Verified — Fulfilling Your Order"}
                </h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  {orderDoc.status === "pending_verification"
                    ? `Your TrxID (${orderDoc.trxId}) is being verified. Delivery starts automatically as soon as payment is approved.`
                    : "Your order has been sent to our automated delivery system. This page updates automatically."}
                </p>
              </div>
            )}

            {orderDoc?.status === "completed" && (
              <div className="py-6 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                <h3 className="font-semibold text-base text-emerald-600">Order Completed!</h3>
                <p className="text-xs text-muted-foreground">
                  {orderDoc.item} has been delivered to UID {orderDoc.uid}.
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setActiveOrderId("");
                    setOrderDoc(null);
                    router.replace("/checkout");
                  }}
                >
                  Place Another Order
                </Button>
              </div>
            )}

            {orderDoc?.status === "fulfillment_failed" && (
              <div className="py-6 text-center space-y-3">
                <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
                <h3 className="font-semibold text-base text-red-600">Fulfillment Failed</h3>
                <p className="text-xs text-muted-foreground">
                  {orderDoc.errorMessage || "Please contact support with your Order ID."}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
