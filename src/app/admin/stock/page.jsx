"use client";
// src/app/admin/stock/page.jsx
// Real-time Stock Management, Low-Stock Thresholds & Stock History

import { useEffect, useState } from "react";
import { subscribeToProducts, updateProduct, logActivity } from "@/lib/admin-firebase";
import { useApp } from "@/context/AppContext";
import { isFirebaseConfigured } from "@/lib/firebase";
import { useToast } from "@/hooks/use-toast";
import PageHeader from "@/components/admin/PageHeader";
import StatusBadge from "@/components/admin/StatusBadge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { AlertTriangle, Layers, Pencil } from "lucide-react";

export default function StockManagementPage() {
  const { toast } = useToast();
  const { topupProducts, updateTopupProduct } = useApp();
  const [firestoreProducts, setFirestoreProducts] = useState([]);
  const [editItem, setEditItem] = useState(null);
  const [stockQty, setStockQty] = useState("");
  const [threshold, setThreshold] = useState("5");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const unsub = subscribeToProducts((items) => setFirestoreProducts(items));
    return () => unsub?.();
  }, []);

  const products = isFirebaseConfigured && firestoreProducts.length > 0 ? firestoreProducts : topupProducts || [];

  const openEdit = (p) => {
    setEditItem(p);
    setStockQty(p.stock !== undefined ? String(p.stock) : "100");
    setThreshold(p.lowStockThreshold !== undefined ? String(p.lowStockThreshold) : "5");
    setReason("");
  };

  const handleSave = async () => {
    if (!editItem) return;
    const nextStock = Math.max(0, Number(stockQty) || 0);
    const nextThreshold = Math.max(0, Number(threshold) || 5);

    try {
      if (isFirebaseConfigured && firestoreProducts.length > 0) {
        await updateProduct(editItem.id, {
          stock: nextStock,
          lowStockThreshold: nextThreshold,
          lastStockReason: reason || "Manual stock adjustment",
        });
        await logActivity(
          "Admin",
          "STOCK_ADJUST",
          `Updated stock for ${editItem.name} to ${nextStock} (${reason || "Manual"})`
        );
      } else {
        updateTopupProduct(editItem.slug, {
          stock: nextStock,
          lowStockThreshold: nextThreshold,
        });
      }
      toast({ title: "Stock Updated", description: `${editItem.name} stock set to ${nextStock}.` });
      setEditItem(null);
    } catch (err) {
      toast({ variant: "destructive", title: "Failed", description: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Management"
        description="Monitor inventory levels, configure low-stock alerts, and log stock adjustments."
      />

      <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/30">
              <tr>
                {["Product", "Category", "Available Stock", "Low-Stock Alert", "Health", "Action"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {products.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    <Layers className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    No products found.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const stockVal = typeof p.stock === "number" ? p.stock : null;
                  const threshVal = typeof p.lowStockThreshold === "number" ? p.lowStockThreshold : 5;
                  const isLow = stockVal !== null && stockVal <= threshVal;

                  return (
                    <tr key={p.id || p.slug} className="border-b border-border/50 last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3 font-semibold text-xs">{p.name}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{p.category || "Game / Top up"}</td>
                      <td className="px-4 py-3 font-mono text-xs font-bold">
                        {stockVal === null ? "Unlimited" : stockVal}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{threshVal}</td>
                      <td className="px-4 py-3">
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 bg-rose-500/10 px-2 py-0.5 rounded-full">
                            <AlertTriangle className="w-3 h-3" /> Low Stock
                          </span>
                        ) : (
                          <StatusBadge status="Available" />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => openEdit(p)}>
                          <Pencil className="w-3 h-3" /> Adjust
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Adjust Stock — {editItem?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Available Stock</Label>
              <Input type="number" value={stockQty} onChange={(e) => setStockQty(e.target.value)} className="mt-1 h-9 text-xs" />
            </div>
            <div>
              <Label className="text-xs">Low-Stock Alert Threshold</Label>
              <Input type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} className="mt-1 h-9 text-xs" />
            </div>
            <div>
              <Label className="text-xs">Adjustment Reason</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Restocked / Sold out" className="mt-1 h-9 text-xs" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditItem(null)}>Cancel</Button>
            <Button size="sm" className="bg-violet-600 hover:bg-violet-700 text-white" onClick={handleSave}>Save Stock</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
