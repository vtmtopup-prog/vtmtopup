"use client";
// src/app/admin/dashboard/page.jsx
// Real-time Firestore Dashboard with 8 KPIs, Revenue & Orders Charts, Top Products, Latest Customers, Recent Activities & Quick Actions

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  subscribeToOrders,
  subscribeToUsers,
  subscribeToProducts,
  subscribeToActivities,
  subscribeToTransactions,
} from "@/lib/admin-firebase";
import { toSafeDate } from "@/lib/utils";
import KpiCard from "@/components/admin/KpiCard";
import PageHeader from "@/components/admin/PageHeader";
import StatusBadge from "@/components/admin/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  ShoppingCart,
  Users,
  DollarSign,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Package,
  Layers,
  Activity,
  Plus,
  Cpu,
  ArrowRight,
  TrendingUp,
  ArrowLeftRight,
} from "lucide-react";

function fmtMoney(n) {
  return "৳" + Number(n || 0).toLocaleString("en-US");
}

function build7DayAnalytics(orders) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({
      date: d.toLocaleDateString("en-US", { weekday: "short" }),
      isoDate: d.toISOString().split("T")[0],
      revenue: 0,
      orders: 0,
    });
  }

  orders.forEach((o) => {
    if (!o.createdAt) return;
    const ts = toSafeDate(o.createdAt);
    const iso = ts.toISOString().split("T")[0];
    const slot = days.find((d) => d.isoDate === iso);
    if (!slot) return;
    slot.orders += 1;
    const st = (o.status || "").toLowerCase();
    if (st === "completed") {
      slot.revenue += Number(o.amount) || 0;
    }
  });

  return days;
}

export default function DashboardPage() {
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [products, setProducts] = useState([]);
  const [activities, setActivities] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rtdbError, setRtdbError] = useState("");

  const [datePreset, setDatePreset] = useState("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  useEffect(() => {
    const onErr = (err) => {
      setLoading(false);
      setRtdbError(err?.message || "Failed to connect to Firebase Realtime Database.");
    };
    const u1 = subscribeToOrders((data) => {
      setOrders(data);
      setLoading(false);
    }, onErr);
    const u2 = subscribeToUsers((data) => setUsers(data), onErr);
    const u3 = subscribeToProducts((data) => setProducts(data), onErr);
    const u4 = subscribeToActivities((data) => setActivities(data));
    const u5 = subscribeToTransactions((data) => setTransactions(data));
    return () => {
      u1?.();
      u2?.();
      u3?.();
      u4?.();
      u5?.();
    };
  }, []);

  const filteredOrders = useMemo(() => {
    if (datePreset === "all") return orders;
    const now = new Date();
    let start = null;
    let end = null;

    if (datePreset === "today") {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (datePreset === "7d") {
      start = new Date(now.getTime() - 7 * 86400000);
    } else if (datePreset === "30d") {
      start = new Date(now.getTime() - 30 * 86400000);
    } else if (datePreset === "month") {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (datePreset === "custom") {
      if (customFrom) start = new Date(customFrom);
      if (customTo) {
        end = new Date(customTo);
        end.setHours(23, 59, 59, 999);
      }
    }

    return orders.filter((o) => {
      if (!o.createdAt) return false;
      const d = toSafeDate(o.createdAt);
      if (start && d < start) return false;
      if (end && d > end) return false;
      return true;
    });
  }, [orders, datePreset, customFrom, customTo]);

  const stats = useMemo(() => {
    let revenue = 0;
    let pending = 0;
    let completed = 0;
    let failed = 0;

    for (const o of filteredOrders) {
      const st = (o.status || "").toLowerCase();
      if (st === "completed") {
        completed += 1;
        revenue += Number(o.amount) || 0;
      } else if (st === "pending" || st === "pending_payment" || st === "pending_verification") {
        pending += 1;
      } else if (st === "failed" || st === "fulfillment_failed") {
        failed += 1;
      }
    }

    const lowStock = products.filter((p) => {
      if (typeof p.stock !== "number") return false;
      const threshold = typeof p.lowStockThreshold === "number" ? p.lowStockThreshold : 5;
      return p.stock <= threshold;
    }).length;

    return {
      revenue,
      totalOrders: filteredOrders.length,
      totalCustomers: users.length,
      pending,
      completed,
      failed,
      totalTransactions: transactions.length,
      totalProducts: products.length,
      lowStock,
    };
  }, [filteredOrders, users, products, transactions]);

  const chartData = useMemo(() => build7DayAnalytics(filteredOrders), [filteredOrders]);

  const topProducts = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      const name = o.item || "Unknown Item";
      const prev = map.get(name) || { name, count: 0, revenue: 0 };
      prev.count += 1;
      if ((o.status || "").toLowerCase() === "completed") {
        prev.revenue += Number(o.amount) || 0;
      }
      map.set(name, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [orders]);

  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);
  const latestCustomers = useMemo(() => users.slice(0, 5), [users]);
  const recentActivities = useMemo(() => activities.slice(0, 6), [activities]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <PageHeader
          title="Business Overview"
          description="Real-time revenue, orders, catalog stock, and operational activity."
        />
        <div className="flex flex-wrap items-center gap-2">
          <Select value={datePreset} onValueChange={setDatePreset}>
            <SelectTrigger className="h-8 w-36 text-xs rounded-xl">
              <SelectValue placeholder="Date Range" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All Time</SelectItem>
              <SelectItem value="today" className="text-xs">Today</SelectItem>
              <SelectItem value="7d" className="text-xs">Last 7 Days</SelectItem>
              <SelectItem value="30d" className="text-xs">Last 30 Days</SelectItem>
              <SelectItem value="month" className="text-xs">This Month</SelectItem>
              <SelectItem value="custom" className="text-xs">Custom Range</SelectItem>
            </SelectContent>
          </Select>
          {datePreset === "custom" && (
            <>
              <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="h-8 w-36 text-xs" />
              <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="h-8 w-36 text-xs" />
            </>
          )}
          <Link href="/admin/orders">
            <Button size="sm" variant="outline" className="h-8 text-xs rounded-xl gap-1.5">
              <Clock className="w-3.5 h-3.5 text-violet-600" />
              Pending ({stats.pending})
            </Button>
          </Link>
          <Link href="/admin/catalog">
            <Button size="sm" className="h-8 text-xs rounded-xl bg-violet-600 hover:bg-violet-700 text-white gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              Add Product
            </Button>
          </Link>
          <Link href="/admin/api-settings">
            <Button size="sm" variant="outline" className="h-8 text-xs rounded-xl gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              API Config
            </Button>
          </Link>
        </div>
      </div>

      {rtdbError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{rtdbError}</span>
        </div>
      )}

      {/* 8 KPI Cards */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard title="Total Revenue" value={fmtMoney(stats.revenue)} icon={DollarSign} trendLabel="Completed orders" />
          <KpiCard title="Total Orders" value={stats.totalOrders} icon={ShoppingCart} trendLabel="All-time orders" />
          <KpiCard title="Total Customers" value={stats.totalCustomers} icon={Users} trendLabel="Registered accounts" />
          <KpiCard title="Pending Orders" value={stats.pending} icon={Clock} trendLabel="Needs action" />
          <KpiCard title="Completed Orders" value={stats.completed} icon={CheckCircle2} trendLabel="Successfully delivered" />
          <KpiCard title="Failed Orders" value={stats.failed} icon={AlertTriangle} trendLabel="Requires review" />
          <KpiCard title="Total Products" value={stats.totalProducts} icon={Package} trendLabel="Active catalog items" />
          <KpiCard title="Total Transactions" value={stats.totalTransactions} icon={ArrowLeftRight} trendLabel={`${stats.lowStock} low stock items`} />
        </div>
      )}

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Revenue Analytics (7 Days)</CardTitle>
            <CardDescription className="text-xs">Daily completed order revenue in BDT</CardDescription>
          </CardHeader>
          <CardContent className="h-64 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="revenue" stroke="#7c3aed" strokeWidth={2} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Orders Analytics (7 Days)</CardTitle>
            <CardDescription className="text-xs">Total daily order volume</CardDescription>
          </CardHeader>
          <CardContent className="h-64 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="orders" fill="#7c3aed" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent Orders + Top Selling Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-sm font-semibold">Recent Orders</CardTitle>
              <CardDescription className="text-xs">Latest incoming customer orders</CardDescription>
            </div>
            <Link href="/admin/orders" className="text-xs font-semibold text-violet-600 hover:underline flex items-center gap-1">
              View All <ArrowRight className="w-3 h-3" />
            </Link>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-y border-border bg-muted/30 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Order</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Player UID</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Package</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Amount</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No orders found yet.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => (
                    <tr key={o.id} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2.5 font-mono font-semibold">{o.id.slice(0, 10)}</td>
                      <td className="px-4 py-2.5 font-mono text-muted-foreground">{o.uid || "—"}</td>
                      <td className="px-4 py-2.5 truncate max-w-[160px]">{o.item}</td>
                      <td className="px-4 py-2.5 font-bold">{fmtMoney(o.amount)}</td>
                      <td className="px-4 py-2.5"><StatusBadge status={o.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-violet-600" />
              Top Selling Products
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {topProducts.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">No sales data yet.</p>
            ) : (
              topProducts.map((p, idx) => (
                <div key={p.name} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-violet-500/10 text-violet-600 font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-medium truncate">{p.name}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold">{p.count} orders</p>
                    <p className="text-[11px] text-muted-foreground">{fmtMoney(p.revenue)}</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Latest Customers + Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-sm font-semibold">Latest Customers</CardTitle>
            <Link href="/admin/users" className="text-xs font-semibold text-violet-600 hover:underline">
              Manage
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {latestCustomers.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">No registered customers yet.</p>
            ) : (
              latestCustomers.map((u) => (
                <div key={u.id} className="flex items-center justify-between text-xs border-b border-border/50 pb-2 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{u.name || "Unnamed Customer"}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{u.email || u.phone || u.id}</p>
                  </div>
                  <StatusBadge status={u.status || "Active"} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-zinc-200/80 dark:border-zinc-800">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-violet-600" />
              Recent Activities
            </CardTitle>
            <Link href="/admin/logs" className="text-xs font-semibold text-violet-600 hover:underline">
              Audit Log
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentActivities.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">No audit activities yet.</p>
            ) : (
              recentActivities.map((a) => (
                <div key={a.id} className="flex items-start justify-between gap-2 text-xs border-b border-border/50 pb-2 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{a.action || a.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{a.details || a.desc}</p>
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0">{a.adminName || "System"}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
