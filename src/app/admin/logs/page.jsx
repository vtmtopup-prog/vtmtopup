"use client";
// src/app/admin/logs/page.jsx
// Real-time Admin Activity Audit Log (Firestore + AppContext fallback, search, filters, date range & pagination)

import { useEffect, useMemo, useState } from "react";
import { subscribeToActivities } from "@/lib/admin-firebase";
import { useApp } from "@/context/AppContext";
import { isFirebaseConfigured } from "@/lib/firebase";
import PageHeader from "@/components/admin/PageHeader";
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
import { Search, Activity } from "lucide-react";
import { cn, formatDateTime, toSafeDate } from "@/lib/utils";

const ACTION_COLORS = {
  success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  error:   "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20",
  warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  info:    "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
};

export default function LogsPage() {
  const { activities: localActivities } = useApp();
  const [firestoreLogs, setFirestoreLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsub = subscribeToActivities((items) => setFirestoreLogs(items));
    return () => unsub?.();
  }, []);

  const logs = useMemo(() => {
    if (isFirebaseConfigured && firestoreLogs.length > 0) return firestoreLogs;
    return localActivities || [];
  }, [firestoreLogs, localActivities]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const fromDate = dateFrom ? new Date(dateFrom) : null;
    const toDate = dateTo ? new Date(dateTo) : null;
    if (toDate) toDate.setHours(23, 59, 59, 999);

    return logs.filter((l) => {
      const action = l.action || l.title || "";
      const desc = l.details || l.desc || "";
      const admin = l.adminName || l.adminEmail || "Admin";
      const okAction = actionFilter === "All" || action.toLowerCase().includes(actionFilter.toLowerCase());
      const okSearch = !q || [admin, action, desc, l.ipAddress].join(" ").toLowerCase().includes(q);
      if (!okAction || !okSearch) return false;

      if (fromDate || toDate) {
        const ts = toSafeDate(l.timestamp || l.id || l.time);
        if (fromDate && ts < fromDate) return false;
        if (toDate && ts > toDate) return false;
      }
      return true;
    });
  }, [logs, search, actionFilter, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity Log"
        description={`${logs.length} administrative audit events recorded`}
      />

      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-2 items-center">
          <Select value={actionFilter} onValueChange={(v) => { setActionFilter(v); setPage(1); }}>
            <SelectTrigger className="h-8 w-40 text-xs"><SelectValue placeholder="Action" /></SelectTrigger>
            <SelectContent>
              {["All", "ORDER", "PRODUCT", "STOCK", "STAFF", "SETTINGS", "VOUCHER", "USER"].map((a) => (
                <SelectItem key={a} value={a} className="text-xs">{a === "All" ? "All Actions" : a}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="h-8 w-36 text-xs" />
          <Input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="h-8 w-36 text-xs" />
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search admin, action, IP…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-8 h-8 text-xs w-64"
          />
        </div>
      </div>

      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/30">
              <tr>
                {["Admin", "Action", "Description", "IP Address", "Timestamp"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-14 text-center text-sm text-muted-foreground">
                    <Activity className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    No matching audit activity recorded.
                  </td>
                </tr>
              ) : (
                paginated.map((l) => (
                  <tr key={l.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-2.5 text-xs font-semibold">
                      {l.adminName || "Admin"}
                      {l.adminEmail && <div className="text-[11px] font-normal text-muted-foreground">{l.adminEmail}</div>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold border",
                        ACTION_COLORS[l.type] || ACTION_COLORS.info
                      )}>
                        {l.action || l.title || "ACTION"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground max-w-md">{l.details || l.desc}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{l.ipAddress || "—"}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap font-mono">
                      {formatDateTime(l.timestamp || l.id || l.time)}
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
          <span>Page {page} of {totalPages} ({filtered.length} logs)</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
