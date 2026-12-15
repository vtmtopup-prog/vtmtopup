"use client";
// src/app/admin/vouchers/page.jsx
// Secure UniPin Voucher Management (Masked Codes, CSV Bulk Import, Status & Denomination Filters)

import { useEffect, useMemo, useState } from "react";
import { adminFetch } from "@/lib/admin-api";
import { isFirebaseConfigured } from "@/lib/firebase";
import { useToast } from "@/hooks/use-toast";
import PageHeader from "@/components/admin/PageHeader";
import StatusBadge from "@/components/admin/StatusBadge";
import KpiCard from "@/components/admin/KpiCard";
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
import { Plus, Upload, Search, Ticket, CheckCircle2, ShoppingBag, Trash2, Loader2 } from "lucide-react";

const STATUSES = ["Available", "Reserved", "Sold", "Used", "Expired"];

export default function VouchersPage() {
  const { toast } = useToast();
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [denomFilter, setDenomFilter] = useState("All");

  // Add / CSV Import Dialog
  const [addOpen, setAddOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [denomination, setDenomination] = useState("20 UC / 25 Diamonds");
  const [csvText, setCsvText] = useState("");

  const loadVouchers = async () => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }
    try {
      const res = await adminFetch("/api/admin/vouchers");
      setVouchers(res.vouchers || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVouchers();
  }, []);

  const denominations = useMemo(() => {
    const set = new Set(vouchers.map((v) => v.denomination).filter(Boolean));
    return ["All", ...Array.from(set)];
  }, [vouchers]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return vouchers.filter((v) => {
      const okStatus = statusFilter === "All" || v.status === statusFilter;
      const okDenom = denomFilter === "All" || v.denomination === denomFilter;
      const okSearch =
        !q ||
        [v.id, v.maskedCode, v.denomination, v.orderId]
          .join(" ")
          .toLowerCase()
          .includes(q);
      return okStatus && okDenom && okSearch;
    });
  }, [vouchers, statusFilter, denomFilter, search]);

  const stats = useMemo(() => {
    return {
      total: vouchers.length,
      available: vouchers.filter((v) => v.status === "Available").length,
      sold: vouchers.filter((v) => v.status === "Sold").length,
      used: vouchers.filter((v) => v.status === "Used").length,
    };
  }, [vouchers]);

  const handleAddSingle = async () => {
    if (!code.trim()) return;
    setSaving(true);
    try {
      await adminFetch("/api/admin/vouchers", {
        method: "POST",
        body: JSON.stringify({
          vouchers: [{ code: code.trim(), pin: pin.trim(), denomination: denomination.trim() }],
        }),
      });
      toast({ title: "Voucher Added", description: "Voucher stored securely." });
      setCode("");
      setPin("");
      setAddOpen(false);
      await loadVouchers();
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleCsvImport = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = lines.map((line) => {
      const [c, p = "", d = "Standard"] = line.split(",").map((s) => s.trim());
      return { code: c, pin: p, denomination: d };
    });
    if (parsed.length === 0) return;

    setSaving(true);
    try {
      const res = await adminFetch("/api/admin/vouchers", {
        method: "POST",
        body: JSON.stringify({ vouchers: parsed }),
      });
      toast({ title: "Bulk Import Complete", description: `${res.added} vouchers imported.` });
      setCsvText("");
      setCsvOpen(false);
      await loadVouchers();
    } catch (err) {
      toast({ variant: "destructive", title: "Import Failed", description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    try {
      await adminFetch("/api/admin/vouchers", {
        method: "PATCH",
        body: JSON.stringify({ id, status: nextStatus }),
      });
      toast({ title: "Updated", description: `Voucher status set to ${nextStatus}.` });
      await loadVouchers();
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    }
  };

  const handleDelete = async (id) => {
    try {
      await adminFetch(`/api/admin/vouchers?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      toast({ title: "Deleted", description: "Voucher removed." });
      await loadVouchers();
    } catch (err) {
      toast({ variant: "destructive", title: "Delete Failed", description: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title="UniPin Vouchers"
          description="Securely manage voucher inventory, denominations, and bulk CSV imports. Full codes are masked."
        />
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setCsvOpen(true)} className="gap-1.5 rounded-xl">
            <Upload className="w-3.5 h-3.5" /> Import CSV
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)} className="bg-violet-600 hover:bg-violet-700 text-white gap-1.5 rounded-xl">
            <Plus className="w-3.5 h-3.5" /> Add Voucher
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Total Vouchers" value={stats.total} icon={Ticket} />
        <KpiCard title="Available" value={stats.available} icon={CheckCircle2} />
        <KpiCard title="Sold" value={stats.sold} icon={ShoppingBag} />
        <KpiCard title="Used" value={stats.used} icon={Ticket} />
      </div>

      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-36 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              {["All", ...STATUSES].map((s) => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={denomFilter} onValueChange={setDenomFilter}>
            <SelectTrigger className="h-8 w-44 text-xs"><SelectValue placeholder="Denomination" /></SelectTrigger>
            <SelectContent>
              {denominations.map((d) => <SelectItem key={d} value={d} className="text-xs">{d}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search masked code, order ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-8 text-xs w-56"
          />
        </div>
      </div>

      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/30">
              <tr>
                {["Voucher Code (Masked)", "Denomination", "Order ID", "Status", "Actions"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-xs text-muted-foreground">
                    Loading vouchers…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No vouchers found.
                  </td>
                </tr>
              ) : (
                filtered.map((v) => (
                  <tr key={v.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs font-bold">{v.maskedCode}</td>
                    <td className="px-4 py-3 text-xs">{v.denomination}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{v.orderId || "—"}</td>
                    <td className="px-4 py-3"><StatusBadge status={v.status} /></td>
                    <td className="px-4 py-3 flex items-center gap-2">
                      <Select value={v.status} onValueChange={(s) => handleStatusChange(v.id, s)}>
                        <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {STATUSES.map((s) => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button size="sm" variant="destructive" className="h-7 px-2" onClick={() => handleDelete(v.id)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Add Single Voucher */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="text-base">Add UniPin Voucher</DialogTitle></DialogHeader>
          <div className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Voucher Code</Label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 h-9 text-xs font-mono" />
            </div>
            <div>
              <Label className="text-xs">PIN (Optional)</Label>
              <Input value={pin} onChange={(e) => setPin(e.target.value)} className="mt-1 h-9 text-xs font-mono" />
            </div>
            <div>
              <Label className="text-xs">Denomination</Label>
              <Input value={denomination} onChange={(e) => setDenomination(e.target.value)} className="mt-1 h-9 text-xs" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={saving} onClick={handleAddSingle} className="bg-violet-600 hover:bg-violet-700 text-white">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk CSV Import */}
      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="text-base">Bulk Import Vouchers (CSV)</DialogTitle></DialogHeader>
          <div className="space-y-2 text-xs">
            <p className="text-muted-foreground">Paste one voucher per line: <code>CODE,PIN,DENOMINATION</code></p>
            <Textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"UPBD-1234-5678,9988,100 Diamonds\nUPBD-8765-4321,1122,100 Diamonds"}
              className="font-mono text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCsvOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={saving} onClick={handleCsvImport} className="bg-violet-600 hover:bg-violet-700 text-white">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />} Import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
