// src/components/admin/KpiCard.jsx

import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";

export default function KpiCard({ title, value, icon: Icon, trend, trendLabel, className }) {
  const isPositive = trend === undefined ? null : trend >= 0;

  return (
    <Card
      className={cn(
        "relative overflow-hidden border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 shadow-xs hover:shadow-md transition-all duration-200 rounded-2xl",
        className
      )}
    >
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
              {title}
            </p>
            <p className="text-2xl font-extrabold tracking-tight text-foreground tabular-nums leading-none">
              {value}
            </p>
            {trendLabel && (
              <p
                className={cn(
                  "text-xs font-medium pt-0.5",
                  isPositive === null
                    ? "text-muted-foreground"
                    : isPositive
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {isPositive !== null && (isPositive ? "↑ " : "↓ ")}
                {trendLabel}
              </p>
            )}
          </div>
          {Icon && (
            <div className="p-2.5 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20 shrink-0">
              <Icon className="w-4 h-4" />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
