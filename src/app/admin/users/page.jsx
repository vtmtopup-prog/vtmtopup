"use client";
// src/app/admin/users/page.jsx
// Complete Customer Management: Search, Filter, Customer Details Modal (Spending, Orders, Transactions), Balance/Diamond Adjust, Block/Unblock

import { useState, useMemo, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  subscribeToUsers,
  subscribeToOrders,
  subscribeToTransactions,
  toggleUserStatus,
  adjustUserBalance as fbAdjustBalance,
  adjustUserDiamonds as fbAdjustDiamonds,
} from "@/lib/admin-firebase";
import { useToast } from "@/hooks/use-toast";
import { formatDateTime } from "@/lib/utils";
import PageHeader from "@/components/admin/PageHeader";
import StatusBadge from "@/components/admin/StatusBadge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, Gem, Wallet, Ban, CheckCircle, Eye, ShieldPlus } from "lucide-react";
import { adminFetch } from "@/lib/admin-api";

function fmt(n) {
  return "৳" + Number(n || 0).toLocaleString("en-US");
}

export default function UsersPage() {
  const { toast } = useToast();
  const {
    users: localUsers,
    orders: localOrders,
    adjustUserBalance,
    adjustUserDiamonds,
    toggleUserBan,
  } = useApp();

  const [fbUsers, setFbUsers] = useState([]);
  const [fbOrders, setFbOrders] = useState([]);
  const [fbTx, setFbTx] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // Adjust dialog
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustType, setAdjustType] = useState("add");

  // Customer details modal
  const [detailUser, setDetailUser] = useState(null);

  // Confirm Block/Unblock dialog
  const [confirmBanUser, setConfirmBanUser] = useState(null);

  // Promote to Admin dialog
  const [promoteUser, setPromoteUser] = useState(null);
  const [promoteRole, setPromoteRole] = useState("Admin");
  const [promoting, setPromoting] = useState(false);

  const handlePromoteAdmin = async () => {
    if (!promoteUser?.email) {
      toast({ variant: "destructive", title: "Missing Email", description: "User must have an email to become an Admin." });
      return;
    }
    setPromoting(true);
    try {
      await adminFetch("/api/admin/staff", {
        method: "POST",
        body: JSON.stringify({
          name: promoteUser.name || promoteUser.email.split("@")[0],
          email: promoteUser.email,
          role: promoteRole,
        }),
      });
      toast({ title: "Admin Assigned", description: `${promoteUser.email} is now ${promoteRole}.` });
      setPromoteUser(null);
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    } finally {
      setPromoting(false);
    }
  };

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const u1 = subscribeToUsers(setFbUsers);
    const u2 = subscribeToOrders(setFbOrders);
    const u3 = subscribeToTransactions(setFbTx);
    return () => {
      u1?.();
      u2?.();
      u3?.();
    };
  }, []);

  const users = isFirebaseConfigured && fbUsers.length > 0 ? fbUsers : localUsers || [];
  const orders = isFirebaseConfigured && fbOrders.length > 0 ? fbOrders : localOrders || [];

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return users.filter((u) => {
      const okStatus = statusFilter === "All" || (u.status || "Active") === statusFilter;
      const okSearch =
        !q ||
        [u.id, u.name, u.email, u.phone, u.rankTier].join(" ").toLowerCase().includes(q);
      return okStatus && okSearch;
    });
  }, [users, search, statusFilter]);

  const customerOrders = useMemo(() => {
    if (!detailUser) return [];
    return orders.filter(
      (o) =>
        o.userId === detailUser.id ||
        (detailUser.email && o.userEmail === detailUser.email) ||
        (detailUser.phone && o.phone === detailUser.phone)
    );
  }, [detailUser, orders]);

  const customerTransactions = useMemo(() => {
    if (!detailUser) return [];
    return fbTx.filter(
      (t) =>
        t.userId === detailUser.id ||
        (detailUser.email && t.userEmail === detailUser.email)
    );
  }, [detailUser, fbTx]);

  const customerSpend = useMemo(() => {
    return customerOrders
      .filter((o) => (o.status || "").toLowerCase() === "completed")
      .reduce((acc, o) => acc + (Number(o.amount) || 0), 0);
  }, [customerOrders]);

  const openAdjust = (u, field) => {
    setAdjustTarget({ ...u, field });
    setAdjustAmount("");
    setAdjustType("add");
  };

  const confirmAdjust = async () => {
    if (!adjustTarget || !adjustAmount) return;
    const amt = Number(adjustAmount);
    if (!amt || amt <= 0) return;

    try {
      if (isFirebaseConfigured && fbUsers.length > 0) {
        if (adjustTarget.field === "balance") {
          await fbAdjustBalance(adjustTarget.id, amt, adjustType);
        } else {
          await fbAdjustDiamonds(adjustTarget.id, amt, adjustType);
        }
      } else {
        if (adjustTarget.field === "balance") {
          adjustUserBalance(adjustTarget.id, amt, adjustType);
        } else {
          adjustUserDiamonds(adjustTarget.id, amt, adjustType);
        }
      }
      toast({ title: "Adjusted", description: `Updated ${adjustTarget.name}'s ${adjustTarget.field}.` });
      setAdjustTarget(null);
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    }
  };

  const executeToggleBan = async () => {
    if (!confirmBanUser) return;
    try {
      if (isFirebaseConfigured && fbUsers.length > 0) {
        await toggleUserStatus(confirmBanUser.id, confirmBanUser.status || "Active");
      } else {
        toggleUserBan(confirmBanUser.id);
      }
      toast({
        title: "Account Updated",
        description: `${confirmBanUser.name} status updated.`,
      });
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    } finally {
      setConfirmBanUser(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Management"
        description={`${users.length} registered customers · Profiles, spending, order history & account controls`}
      />

      <div className="flex flex-wrap gap-2 items-center justify-between">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {["All", "Active", "Banned"].map((s) => (
              <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search ID, name, email, phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-8 text-xs w-64"
          />
        </div>
      </div>

      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/30">
              <tr>
                {["Customer", "Phone / ID", "Balance", "Lifetime Spend", "Status", "Actions"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No customers matching your search.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-xs">{u.name || "Unnamed"}</div>
                      <div className="text-[11px] text-muted-foreground">{u.email || "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono">
                      <div>{u.phone || "—"}</div>
                      <div className="text-[10px] text-muted-foreground">{u.id}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-bold">{fmt(u.balance)}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-violet-600 dark:text-violet-400">
                      {fmt(u.lifetimeSpend)}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={u.status || "Active"} /></td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1" onClick={() => setDetailUser(u)}>
                          <Eye className="w-3 h-3" /> Profile
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1" onClick={() => openAdjust(u, "balance")}>
                          <Wallet className="w-3 h-3" /> Wallet
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1" onClick={() => openAdjust(u, "diamonds")}>
                          <Gem className="w-3 h-3" /> Diamonds
                        </Button>
                        {u.email && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs gap-1 text-violet-600 border-violet-500/30 hover:bg-violet-500/10"
                            onClick={() => {
                              setPromoteUser(u);
                              setPromoteRole("Admin");
                            }}
                          >
                            <ShieldPlus className="w-3 h-3" /> Make Admin
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant={u.status === "Banned" ? "default" : "destructive"}
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() => setConfirmBanUser(u)}
                        >
                          {u.status === "Banned" ? <CheckCircle className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                          {u.status === "Banned" ? "Unblock" : "Block"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Customer Details Modal */}
      <Dialog open={!!detailUser} onOpenChange={(o) => !o && setDetailUser(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">Customer Profile — {detailUser?.name}</DialogTitle>
          </DialogHeader>
          {detailUser && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-muted/40 border">
                <div>
                  <span className="text-muted-foreground">User ID</span>
                  <p className="font-mono font-semibold">{detailUser.id}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Email / Phone</span>
                  <p className="font-semibold">{detailUser.email || "—"}</p>
                  <p className="text-muted-foreground font-mono">{detailUser.phone || "—"}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Registered</span>
                  <p className="font-medium">{detailUser.joinDate || (detailUser.createdAt ? formatDateTime(detailUser.createdAt) : "—")}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Wallet Balance</span>
                  <p className="font-bold text-sm">{fmt(detailUser.balance)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Total Spending</span>
                  <p className="font-bold text-sm text-violet-600">{fmt(customerSpend || detailUser.lifetimeSpend)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Account Status</span>
                  <div className="mt-0.5"><StatusBadge status={detailUser.status || "Active"} /></div>
                </div>
              </div>

              <div>
                <h4 className="font-semibold mb-2">Order History ({customerOrders.length})</h4>
                <div className="border rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/30 border-b">
                      <tr>
                        <th className="px-3 py-2 text-left">Order</th>
                        <th className="px-3 py-2 text-left">Package</th>
                        <th className="px-3 py-2 text-left">Amount</th>
                        <th className="px-3 py-2 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customerOrders.length === 0 ? (
                        <tr><td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">No orders found.</td></tr>
                      ) : (
                        customerOrders.map((o) => (
                          <tr key={o.id} className="border-b last:border-0">
                            <td className="px-3 py-2 font-mono">{o.id.slice(0, 10)}</td>
                            <td className="px-3 py-2">{o.item}</td>
                            <td className="px-3 py-2 font-bold">{fmt(o.amount)}</td>
                            <td className="px-3 py-2"><StatusBadge status={o.status} /></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-semibold mb-2">Transaction History ({customerTransactions.length})</h4>
                <div className="border rounded-xl overflow-hidden max-h-40 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/30 border-b">
                      <tr>
                        <th className="px-3 py-2 text-left">Tx ID</th>
                        <th className="px-3 py-2 text-left">Method</th>
                        <th className="px-3 py-2 text-left">Amount</th>
                        <th className="px-3 py-2 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customerTransactions.length === 0 ? (
                        <tr><td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">No transactions recorded.</td></tr>
                      ) : (
                        customerTransactions.map((t) => (
                          <tr key={t.id} className="border-b last:border-0">
                            <td className="px-3 py-2 font-mono">{t.id.slice(0, 10)}</td>
                            <td className="px-3 py-2">{t.method || "—"}</td>
                            <td className="px-3 py-2 font-bold">{fmt(t.amount)}</td>
                            <td className="px-3 py-2"><StatusBadge status={t.status || "Pending"} /></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Adjust Balance / Diamonds Dialog */}
      <Dialog open={!!adjustTarget} onOpenChange={(o) => !o && setAdjustTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">
              Adjust {adjustTarget?.field === "balance" ? "Wallet Balance" : "Diamonds"} — {adjustTarget?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <Select value={adjustType} onValueChange={setAdjustType}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="add" className="text-xs">Add (+)</SelectItem>
                <SelectItem value="deduct" className="text-xs">Deduct (-)</SelectItem>
              </SelectContent>
            </Select>
            <Input
              type="number"
              placeholder="Amount"
              value={adjustAmount}
              onChange={(e) => setAdjustAmount(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAdjustTarget(null)}>Cancel</Button>
            <Button size="sm" className="bg-violet-600 hover:bg-violet-700 text-white" onClick={confirmAdjust}>Apply</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Block / Unblock Confirmation */}
      <AlertDialog open={!!confirmBanUser} onOpenChange={(o) => !o && setConfirmBanUser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmBanUser?.status === "Banned" ? "Unblock Customer?" : "Block Customer?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to {confirmBanUser?.status === "Banned" ? "unblock" : "block"}{" "}
              <strong>{confirmBanUser?.name}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executeToggleBan}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Promote Customer to Admin Dialog */}
      <Dialog open={!!promoteUser} onOpenChange={(o) => !o && setPromoteUser(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Assign Admin Role — {promoteUser?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              Grant admin access to <span className="font-mono font-semibold text-foreground">{promoteUser?.email}</span>:
            </p>
            <Select value={promoteRole} onValueChange={setPromoteRole}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["Super Admin", "Admin", "Order Manager", "Product Manager", "Finance Manager", "Support Staff"].map((r) => (
                  <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPromoteUser(null)}>Cancel</Button>
            <Button
              size="sm"
              disabled={promoting}
              className="bg-violet-600 hover:bg-violet-700 text-white"
              onClick={handlePromoteAdmin}
            >
              {promoting ? "Assigning…" : "Assign Admin"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
