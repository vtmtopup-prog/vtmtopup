"use client";
// src/app/admin/orders/page.jsx
// Complete Order Management: Search, Multi-Filter, Order Details & Timeline Modal, Admin Notes, Manual & Team Nano Fulfillment

import { useState, useMemo, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { isFirebaseConfigured } from "@/lib/firebase";
import { subscribeToOrders, updateOrderStatus } from "@/lib/admin-firebase";
import { adminFetch } from "@/lib/admin-api";
import { useToast } from "@/hooks/use-toast";
import PageHeader from "@/components/admin/PageHeader";
import StatusBadge from "@/components/admin/StatusBadge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check, X, Search, Loader2, Eye, Clock, Copy } from "lucide-react";

const TABS = ["All", "Pending", "Processing", "Completed", "Failed", "Cancelled", "Refunded"];

function fmt(n) {
  return "৳" + Number(n || 0).toLocaleString("en-US");
}

function matchesTab(orderStatus, tab) {
  if (tab === "All") return true;
  const s = (orderStatus || "").toLowerCase();
  if (tab === "Pending") return s === "pending" || s === "pending_payment" || s === "pending_verification";
  if (tab === "Processing") return s === "processing" || s === "payment_verified";
  if (tab === "Failed") return s === "failed" || s === "fulfillment_failed";
  return s === tab.toLowerCase();
}

export default function OrdersPage() {
  const { toast } = useToast();
  const { orders: localOrders, approveOrder, cancelOrder } = useApp();
  const [firestoreOrders, setFirestoreOrders] = useState([]);
  const [tab, setTab] = useState("All");
  const [methodFilter, setMethodFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [fulfillingId, setFulfillingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const handleCopyRequest = (o) => {
    const text = `Order: ${o.id} | Player UID: ${o.uid || "N/A"} | Package: ${o.item} | Amount: ৳${o.amount} | Method: ${o.method || "Wallet"}`;
    navigator.clipboard?.writeText(text);
    setCopiedId(o.id);
    toast({ title: "Copied", description: "Order request copied to clipboard." });
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Order Details Drawer / Modal
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [adminNote, setAdminNote] = useState("");
  const [modalStatus, setModalStatus] = useState("");
  const [savingModal, setSavingModal] = useState(false);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsub = subscribeToOrders((items) => setFirestoreOrders(items));
    return () => unsub?.();
  }, []);

  const orders = useMemo(() => {
    const map = new Map();
    for (const o of localOrders || []) map.set(o.id, o);
    for (const o of firestoreOrders || []) map.set(o.id, o);
    return Array.from(map.values());
  }, [localOrders, firestoreOrders]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return orders.filter((o) => {
      const okTab = matchesTab(o.status, tab);
      const okMethod =
        methodFilter === "All" ||
        (o.method || "Wallet").toLowerCase() === methodFilter.toLowerCase();
      const okSearch =
        !q ||
        [o.id, o.user, o.customer, o.playerName, o.item, o.trxId, o.phone, o.uid]
          .join(" ")
          .toLowerCase()
          .includes(q);
      return okTab && okMethod && okSearch;
    });
  }, [orders, tab, methodFilter, search]);

  const openDetails = (order) => {
    setSelectedOrder(order);
    setAdminNote(order.adminNote || "");
    setModalStatus(order.status || "Pending");
  };

  const handleSaveDetails = async () => {
    if (!selectedOrder) return;
    setSavingModal(true);
    try {
      if (isFirebaseConfigured) {
        await adminFetch("/api/admin/orders", {
          method: "PATCH",
          body: JSON.stringify({
            orderId: selectedOrder.id,
            status: modalStatus,
            adminNote,
          }),
        });
      } else {
        if (modalStatus === "Completed") approveOrder(selectedOrder.id);
        if (modalStatus === "Cancelled") cancelOrder(selectedOrder.id, adminNote || "Cancelled");
      }
      toast({ title: "Order Updated", description: `Order ${selectedOrder.id} saved.` });
      setSelectedOrder(null);
    } catch (err) {
      toast({ variant: "destructive", title: "Update Failed", description: err.message });
    } finally {
      setSavingModal(false);
    }
  };

  const handleApproveAndFulfill = async (order) => {
    if (order.type === "shell" || order.type === "likes" || order.type === "unipin") {
      setFulfillingId(order.id);
      try {
        await updateOrderStatus(order.id, "payment_verified");
        const endpoint =
          order.type === "likes"
            ? "/api/fulfill/likes"
            : order.type === "unipin"
            ? "/api/fulfill/unipin"
            : "/api/fulfill/shell";
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: order.id }),
        });
        const data = await res.json();
        if (!res.ok || !data.status) {
          toast({ variant: "destructive", title: "Fulfillment Failed", description: data.message || "Error" });
        } else {
          toast({
            title: data.awaitingWebhook ? "Submitted to Provider" : "Order Fulfilled",
            description: data.awaitingWebhook
              ? `Order ${order.id} awaiting async webhook.`
              : `Order ${order.id} fulfilled via Team Nano.`,
          });
        }
      } catch (err) {
        toast({ variant: "destructive", title: "Error", description: err.message });
      } finally {
        setFulfillingId(null);
      }
      return;
    }

    approveOrder(order.id);
    toast({ title: "Order Approved", description: `Order ${order.id} marked Completed.` });
  };

  const handleQuickStatus = async (order, newStatus) => {
    if (newStatus === "Completed" || newStatus === "payment_verified") {
      await handleApproveAndFulfill(order);
    } else if (newStatus === "Cancelled") {
      if (order.type === "shell" || order.type === "likes" || order.type === "unipin") {
        await updateOrderStatus(order.id, "cancelled");
      } else {
        cancelOrder(order.id, "Cancelled by Admin");
      }
      toast({ title: "Order Cancelled", description: `Order ${order.id} cancelled.` });
    }
  };

  const pendingCount = orders.filter((o) => matchesTab(o.status, "Pending")).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Order Management"
        description={`${orders.length} total orders · ${pendingCount} pending review`}
      />

      <div className="flex flex-wrap gap-3 items-center justify-between">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-9 flex-wrap">
            {TABS.map((t) => (
              <TabsTrigger key={t} value={t} className="text-xs px-3 h-7">
                {t}
                {t === "Pending" && pendingCount > 0 && (
                  <span className="ml-1.5 bg-violet-600 text-white text-[10px] font-bold rounded-full px-1.5 py-0.2">
                    {pendingCount}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <Select value={methodFilter} onValueChange={setMethodFilter}>
            <SelectTrigger className="h-8 w-32 text-xs">
              <SelectValue placeholder="Method" />
            </SelectTrigger>
            <SelectContent>
              {["All", "bKash", "Nagad", "Rocket", "Wallet"].map((m) => (
                <SelectItem key={m} value={m} className="text-xs">{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              placeholder="Search ID, player, TrxID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs w-56"
            />
          </div>
        </div>
      </div>

      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/30">
              <tr>
                {["Order ID", "Customer / Player UID", "Package", "Method", "TrxID", "Amount", "Status", "Actions"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No orders matching your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((o) => (
                  <tr key={o.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-foreground">
                      {o.id.slice(0, 12)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-xs text-foreground">
                        {o.playerName || o.user || o.customer || "Guest"}
                      </div>
                      {o.uid && <div className="text-[11px] text-violet-600 dark:text-violet-400 font-mono">UID: {o.uid}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs max-w-[160px] truncate font-medium">{o.item}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{o.method || "Wallet"}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{o.trxId || "—"}</td>
                    <td className="px-4 py-3 text-xs font-extrabold">{fmt(o.amount)}</td>
                    <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                    <td className="px-4 py-3">
                      {o.noVoucherStock ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs gap-1"
                          onClick={() => handleCopyRequest(o)}
                        >
                          {copiedId === o.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === o.id ? "Copied" : "Copy Request"}
                        </Button>
                      ) : (
                      <div className="flex items-center gap-1.5">
                        {matchesTab(o.status, "Pending") && (
                          <>
                            <Button
                              size="sm"
                              disabled={fulfillingId === o.id}
                              className="h-7 px-2.5 text-xs bg-violet-600 hover:bg-violet-700 text-white gap-1"
                              onClick={() => handleQuickStatus(o, "Completed")}
                            >
                              {fulfillingId === o.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              {o.type === "shell" || o.type === "likes" || o.type === "unipin" ? "Approve & Fulfill" : "Approve"}
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 px-2 text-xs"
                              onClick={() => handleQuickStatus(o, "Cancelled")}
                            >
                              <X className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() => openDetails(o)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </Button>
                      </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Order Details & Timeline Modal */}
      <Dialog open={!!selectedOrder} onOpenChange={(open) => !open && setSelectedOrder(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Order #{selectedOrder?.id}
            </DialogTitle>
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-muted/40 border">
                <div>
                  <span className="text-muted-foreground">Customer / Player</span>
                  <p className="font-semibold">{selectedOrder.playerName || selectedOrder.user || "Guest"}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Player UID</span>
                  <p className="font-mono font-semibold">{selectedOrder.uid || "—"}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Package</span>
                  <p className="font-semibold">{selectedOrder.item}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Amount & Method</span>
                  <p className="font-semibold">{fmt(selectedOrder.amount)} ({selectedOrder.method || "Wallet"})</p>
                </div>
                <div>
                  <span className="text-muted-foreground">TrxID</span>
                  <p className="font-mono">{selectedOrder.trxId || "—"}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Current Status</span>
                  <div className="mt-0.5"><StatusBadge status={selectedOrder.status} /></div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Update Order Status</Label>
                <Select value={modalStatus} onValueChange={setModalStatus}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Pending", "Processing", "Completed", "Failed", "Cancelled", "Refunded"].map((s) => (
                      <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Internal Admin Note</Label>
                <Textarea
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder="Add internal notes about verification, refunds, or manual processing…"
                  rows={3}
                  className="text-xs"
                />
              </div>

              {Array.isArray(selectedOrder.timeline) && selectedOrder.timeline.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-violet-600" />
                    Activity Timeline
                  </Label>
                  <div className="max-h-32 overflow-y-auto space-y-1.5 border rounded-xl p-2.5 bg-muted/20">
                    {selectedOrder.timeline.map((t, i) => (
                      <div key={i} className="flex justify-between gap-2 text-[11px] border-b border-border/40 pb-1 last:border-0">
                        <span className="font-medium">{t.note || t.status}</span>
                        <span className="text-muted-foreground shrink-0">{t.actor}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSelectedOrder(null)}>
              Close
            </Button>
            <Button
              size="sm"
              disabled={savingModal}
              onClick={handleSaveDetails}
              className="bg-violet-600 hover:bg-violet-700 text-white"
            >
              {savingModal && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
