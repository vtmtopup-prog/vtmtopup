"use client";
// src/app/admin/transactions/page.jsx
// Real-time Payment & Wallet Transactions Ledger

import { useEffect, useMemo, useState } from "react";
import { subscribeToTransactions } from "@/lib/admin-firebase";
import { useApp } from "@/context/AppContext";
import { isFirebaseConfigured } from "@/lib/firebase";
import { formatDateTime } from "@/lib/utils";
import PageHeader from "@/components/admin/PageHeader";
import StatusBadge from "@/components/admin/StatusBadge";
import KpiCard from "@/components/admin/KpiCard";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeftRight, CheckCircle2, Clock, Search, XCircle } from "lucide-react";

function fmt(n) {
  return "৳" + Number(n || 0).toLocaleString("en-US");
}

export default function TransactionsPage() {
  const { orders, addMoneyRequests } = useApp();
  const [firestoreTx, setFirestoreTx] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [methodFilter, setMethodFilter] = useState("All");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsub = subscribeToTransactions((items) => setFirestoreTx(items));
    return () => unsub?.();
  }, []);

  // Merge Firestore transactions with derived payment records when in preview mode
  const transactions = useMemo(() => {
    if (isFirebaseConfigured && firestoreTx.length > 0) return firestoreTx;
    const fromAddMoney = (addMoneyRequests || []).map((r) => ({
      id: r.id,
      type: "Add Money",
      user: r.user || r.userEmail || "Customer",
      method: r.method || "bKash",
      trxId: r.trxId || "—",
      amount: r.amount || 0,
      status: r.status || "Pending",
      createdAt: r.createdAt || r.time,
    }));
    const fromOrders = (orders || []).map((o) => ({
      id: `TX-${o.id}`,
      type: "Order Payment",
      user: o.playerName || o.user || "Customer",
      method: o.method || "Wallet",
      trxId: o.trxId || o.id,
      amount: o.amount || 0,
      status: o.status || "Pending",
      createdAt: o.createdAt || o.time,
    }));
    return [...fromAddMoney, ...fromOrders];
  }, [firestoreTx, addMoneyRequests, orders]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return transactions.filter((t) => {
      const okStatus =
        statusFilter === "All" ||
        (t.status || "").toLowerCase() === statusFilter.toLowerCase();
      const okMethod =
        methodFilter === "All" ||
        (t.method || "").toLowerCase() === methodFilter.toLowerCase();
      const okSearch =
        !q ||
        [t.id, t.user, t.trxId, t.method, t.type]
          .join(" ")
          .toLowerCase()
          .includes(q);
      return okStatus && okMethod && okSearch;
    });
  }, [transactions, statusFilter, methodFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const stats = useMemo(() => {
    let totalVolume = 0;
    let approved = 0;
    let pending = 0;
    for (const t of transactions) {
      const st = (t.status || "").toLowerCase();
      if (st === "completed" || st === "approved" || st === "success") {
        approved += 1;
        totalVolume += Number(t.amount) || 0;
      } else if (st === "pending" || st === "pending_verification") {
        pending += 1;
      }
    }
    return { total: transactions.length, totalVolume, approved, pending };
  }, [transactions]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transactions"
        description="Complete payment gateway, wallet deposit, and order payment ledger."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Total Transactions" value={stats.total} icon={ArrowLeftRight} />
        <KpiCard title="Settled Volume" value={fmt(stats.totalVolume)} icon={CheckCircle2} />
        <KpiCard title="Approved / Completed" value={stats.approved} icon={CheckCircle2} />
        <KpiCard title="Pending Verification" value={stats.pending} icon={Clock} />
      </div>

      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-2">
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="h-8 w-36 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              {["All", "Pending", "Approved", "Completed", "Rejected", "Failed"].map((s) => (
                <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={methodFilter} onValueChange={(v) => { setMethodFilter(v); setPage(1); }}>
            <SelectTrigger className="h-8 w-32 text-xs"><SelectValue placeholder="Gateway" /></SelectTrigger>
            <SelectContent>
              {["All", "bKash", "Nagad", "Rocket", "Wallet"].map((m) => (
                <SelectItem key={m} value={m} className="text-xs">{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search TrxID, user, ID…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-8 h-8 text-xs w-60"
          />
        </div>
      </div>

      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/30">
              <tr>
                {["Tx ID", "Type", "Customer", "Gateway", "TrxID", "Amount", "Status", "Timestamp"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    <XCircle className="w-7 h-7 mx-auto mb-2 opacity-30" />
                    No transactions matching your filters.
                  </td>
                </tr>
              ) : (
                paginated.map((t) => (
                  <tr key={t.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{String(t.id).slice(0, 12)}</td>
                    <td className="px-4 py-3 text-xs">{t.type || "Payment"}</td>
                    <td className="px-4 py-3 text-xs font-medium">{t.user || t.userEmail || "—"}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{t.method || "—"}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{t.trxId || "—"}</td>
                    <td className="px-4 py-3 text-xs font-bold">{fmt(t.amount)}</td>
                    <td className="px-4 py-3"><StatusBadge status={t.status || "Pending"} /></td>
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {t.createdAt ? formatDateTime(t.createdAt) : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Page {page} of {totalPages} ({filtered.length} records)</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
