"use client";
// src/components/admin/AdminSidebar.jsx

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  ShoppingCart,
  Users,
  Package,
  Settings,
  Wallet,
  ChevronLeft,
  ChevronRight,
  Activity,
  ArrowLeftRight,
  Ticket,
  ShieldCheck,
  ExternalLink,
  Layers,
  Cpu,
  Zap,
  X,
} from "lucide-react";

const NAV_GROUPS = [
  {
    label: "01. OVERVIEW",
    items: [
      { href: "/admin/dashboard", icon: LayoutDashboard, label: "Dashboard" },
      { href: "/admin/logs", icon: Activity, label: "Activity Log" },
    ],
  },
  {
    label: "02. ORDER MANAGEMENT",
    items: [
      { href: "/admin/orders", icon: ShoppingCart, label: "All Orders" },
      { href: "/admin/add-money", icon: Wallet, label: "Add Money" },
      { href: "/admin/transactions", icon: ArrowLeftRight, label: "Transactions" },
    ],
  },
  {
    label: "03. PRODUCTS & CATALOG",
    items: [
      { href: "/admin/catalog", icon: Package, label: "Catalog & Offers" },
      { href: "/admin/stock", icon: Layers, label: "Stock Management" },
      { href: "/admin/vouchers", icon: Ticket, label: "UniPin Vouchers" },
    ],
  },
  {
    label: "04. CUSTOMER MANAGEMENT",
    items: [
      { href: "/admin/users", icon: Users, label: "All Customers" },
    ],
  },
  {
    label: "05. ADMIN SETTINGS",
    items: [
      { href: "/admin/admins", icon: ShieldCheck, label: "Staff & Permissions" },
      { href: "/admin/api-settings", icon: Cpu, label: "Top-Up API Settings" },
      { href: "/admin/settings", icon: Settings, label: "Site & Payment" },
    ],
  },
];

export default function AdminSidebar({ open, onClose }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={cn(
          "fixed top-0 left-0 z-50 h-screen flex flex-col bg-zinc-950 text-zinc-300 border-r border-zinc-800/80 transition-all duration-200 select-none",
          collapsed ? "w-[72px]" : "w-64",
          open ? "translate-x-0" : "-translate-x-full",
          "lg:translate-x-0 lg:static lg:z-auto"
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            "flex items-center gap-2.5 px-4 h-16 border-b border-zinc-800/80 shrink-0",
            collapsed && "justify-center px-0"
          )}
        >
          <div className="w-8 h-8 rounded-xl bg-violet-600 flex items-center justify-center text-white shadow-sm shadow-violet-600/30 shrink-0">
            <Zap className="w-4 h-4 fill-current" />
          </div>

          {!collapsed && (
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-sm tracking-tight text-white truncate">
                VTM TopUp
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-violet-400">
                Admin Console
              </span>
            </div>
          )}

          <button
            onClick={() => setCollapsed((p) => !p)}
            className="ml-auto hidden lg:flex items-center justify-center w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
            aria-label="Toggle sidebar"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>

          <button
            onClick={onClose}
            className="ml-auto lg:hidden flex items-center justify-center w-7 h-7 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                  {group.label}
                </p>
              )}
              <ul className="space-y-1">
                {group.items.map(({ href, icon: Icon, label }) => {
                  const active = pathname === href || pathname.startsWith(href + "/");
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={onClose}
                        title={collapsed ? label : undefined}
                        className={cn(
                          "group flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-all",
                          active
                            ? "bg-violet-600/15 text-violet-300 border border-violet-500/30"
                            : "text-zinc-400 hover:bg-zinc-900 hover:text-white border border-transparent",
                          collapsed && "justify-center px-0"
                        )}
                      >
                        <Icon
                          className={cn(
                            "w-4 h-4 shrink-0 transition-colors",
                            active ? "text-violet-400" : "text-zinc-400 group-hover:text-white"
                          )}
                        />
                        {!collapsed && <span className="truncate">{label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="shrink-0 p-3 border-t border-zinc-800/80">
          <Link
            href="/"
            target="_blank"
            className={cn(
              "flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors",
              collapsed && "justify-center px-0"
            )}
            title={collapsed ? "View Storefront" : undefined}
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>View Storefront</span>}
          </Link>
        </div>
      </aside>
    </>
  );
}
