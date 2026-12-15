// src/components/admin/StatusBadge.jsx

import { cn } from "@/lib/utils";

const STATUS_MAP = {
  // Legacy / AppContext Orders
  Pending:              "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
  Processing:           "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20",
  Completed:            "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  Cancelled:            "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
  Failed:               "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
  // Team Nano / Firestore Orders
  pending_payment:      "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
  pending_verification: "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20",
  payment_verified:     "bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-500/20",
  processing:           "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/20",
  completed:            "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  fulfillment_failed:   "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
  cancelled:            "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
  // Users
  Active:               "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  Banned:               "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
  // Money
  Approved:             "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  Rejected:             "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
  // Generic
  Available:            "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  Hidden:               "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
};

export default function StatusBadge({ status }) {
  const cls =
    STATUS_MAP[status] ??
    "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20";
  const label = String(status || "Unknown").replace(/_/g, " ");

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize whitespace-nowrap",
        cls
      )}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
}
