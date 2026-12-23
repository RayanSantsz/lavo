import { AlertTriangle, Inbox, RefreshCw, Sparkles, WifiOff, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-card border border-border bg-surface px-6 text-center",
        compact ? "py-10" : "py-16",
        className,
      )}
    >
      <span className="lv-empty-art mb-4">
        <span className="lv-empty-bubble lv-empty-bubble--1" aria-hidden="true" />
        <span className="lv-empty-bubble lv-empty-bubble--2" aria-hidden="true" />
        <span className="lv-empty-bubble lv-empty-bubble--3" aria-hidden="true" />
        <span className="flex size-12 items-center justify-center rounded-card bg-accent-soft text-accent">
          <Icon className="size-6" strokeWidth={1.8} aria-hidden="true" />
        </span>
      </span>
      <h2 className="text-title font-bold text-fg">{title}</h2>
      {description ? <p className="mt-1.5 max-w-sm text-body text-fg-soft">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Não foi possível carregar",
  description = "Verifique sua conexão e tente novamente.",
  onRetry,
  action,
  kind = "network",
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  action?: ReactNode;
  kind?: "network" | "plan" | "unknown";
  className?: string;
}) {
  const Icon = kind === "plan" ? Sparkles : kind === "network" ? WifiOff : AlertTriangle;
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-card border border-border bg-surface px-6 py-14 text-center",
        className,
      )}
    >
      <span className="mb-4 flex size-12 items-center justify-center rounded-card bg-tone-danger text-danger">
        <Icon className="size-6" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <h2 className="text-title font-bold text-fg">{title}</h2>
      <p className="mt-1.5 max-w-sm text-body text-fg-soft">{description}</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-control-border bg-surface px-5 text-body font-semibold transition-fast hover:bg-surface-hover"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Tentar novamente
          </button>
        ) : null}
        {action}
      </div>
    </div>
  );
}
