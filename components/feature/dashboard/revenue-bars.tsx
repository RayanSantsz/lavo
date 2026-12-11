import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function RevenueBars({
  data,
  className,
}: {
  data: Array<{ key: string; label: string; valueCents: number }>;
  className?: string;
}) {
  const max = Math.max(...data.map((entry) => entry.valueCents), 1);
  const currentKey = data[data.length - 1]?.key;

  return (
    <div className={cn("flex h-40 items-end gap-2 sm:gap-3", className)} role="img" aria-label="Faturamento dos últimos seis meses">
      {data.map((entry) => {
        const height = Math.max(3, Math.round((entry.valueCents / max) * 100));
        const isCurrent = entry.key === currentKey;
        return (
          <div key={entry.key} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
            <div
              className={cn(
                "w-full max-w-12 rounded-t-field transition-fast",
                isCurrent ? "bg-accent" : "bg-primary/15",
              )}
              style={{ height: `${height}%` }}
              title={`${entry.label}: ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(entry.valueCents / 100)}`}
            />
            <span className={cn("text-caption capitalize", isCurrent ? "font-semibold text-fg" : "text-fg-muted")}>
              {entry.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
