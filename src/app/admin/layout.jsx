"use client";
// src/app/admin/layout.jsx
// Protected Admin Layout with Firebase Auth Guard, Collapsible Sidebar & Topbar

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { isFirebaseConfigured } from "@/lib/firebase";
import { adminFetch } from "@/lib/admin-api";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminTopbar from "@/components/admin/AdminTopbar";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

const PAGE_TITLES = {
  "/admin/dashboard":    "Dashboard",
  "/admin/orders":       "Order Management",
  "/admin/add-money":    "Add Money Requests",
  "/admin/transactions": "Transactions",
  "/admin/users":        "Customer Management",
  "/admin/admins":       "Staff & Permissions",
  "/admin/catalog":      "Products & Catalog",
  "/admin/stock":        "Stock Management",
  "/admin/vouchers":     "UniPin Vouchers",
  "/admin/api-settings": "Top-Up API Settings",
  "/admin/settings":     "Site & Payment Settings",
  "/admin/logs":         "Activity Audit Logs",
};

function getTitle(pathname) {
  if (pathname?.startsWith("/admin/catalog/")) return "Product Recharge Options";
  return PAGE_TITLES[pathname] ?? "Admin";
}

export default function AdminLayout({ children }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [adminChecking, setAdminChecking] = useState(true);
  const [adminAuthorized, setAdminAuthorized] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setAdminChecking(false);
      setAdminAuthorized(false);
      router.replace(`/login?redirect=${encodeURIComponent(pathname || "/admin/dashboard")}`);
      return;
    }

    let active = true;
    setAdminChecking(true);
    adminFetch("/api/admin/me")
      .then(() => {
        if (active) setAdminAuthorized(true);
      })
      .catch(() => {
        if (active) setAdminAuthorized(false);
      })
      .finally(() => {
        if (active) setAdminChecking(false);
      });

    return () => {
      active = false;
    };
  }, [user, loading, router, pathname]);

  if (loading || (user && adminChecking)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 border-2 border-violet-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Verifying admin authorization…</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  if (!adminAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="max-w-sm w-full border rounded-2xl p-6 text-center space-y-4 bg-card shadow-sm">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-bold">Access Denied</h2>
            <p className="text-xs text-muted-foreground">
              Your account ({user.email}) is not authorized to access the VTM TopUp Admin Panel.
            </p>
          </div>
          <div className="flex justify-center gap-2">
            <Link href="/">
              <Button size="sm" variant="outline">Back to Store</Button>
            </Link>
            <Link href="/login">
              <Button size="sm" className="bg-violet-600 hover:bg-violet-700 text-white">Switch Account</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <AdminTopbar onMenuClick={() => setSidebarOpen(true)} title={getTitle(pathname)} />

        {!isFirebaseConfigured && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-2 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Firebase Not Configured:</strong> Add your <code>NEXT_PUBLIC_FIREBASE_*</code> environment variables in <code>.env.local</code> to connect live Realtime Database data.
            </span>
          </div>
        )}

        <main className="flex-1 overflow-y-auto bg-slate-50/70 dark:bg-slate-950/40 p-4 lg:p-6">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
