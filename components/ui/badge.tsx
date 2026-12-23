import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { STATUS_CONFIG, type StatusTone, type WorkOrderDisplayStatus } from "@/domain/work-order/status";
import { QUOTE_STATUS_CONFIG } from "@/domain/quote";
import type { QuoteStatus } from "@/domain/entities";

const toneClasses: Record<StatusTone, string> = {
  neutral: "bg-tone-neutral text-on-tone-neutral",
  info: "bg-tone-info text-info",
  accent: "bg-tone-accent text-accent",
  success: "bg-tone-success text-success",
  warning: "bg-tone-warning text-warning",
  danger: "bg-tone-danger text-danger",
};

const dotClasses: Record<StatusTone, string> = {
  neutral: "bg-on-tone-neutral",
  info: "bg-info",
  accent: "bg-accent",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

/** Selos de status do Lavô: aguardando (anel), lavagem (gota), produção (losango), pronto (✓), cancelada (×). */
const statusDotClass: Partial<Record<WorkOrderDisplayStatus, string>> = {
  orcada: "lv-dot--hollow",
  em_lavagem: "lv-dot--drip",
  em_reforma: "lv-dot--diamond",
  em_manutencao: "lv-dot--diamond",
  pronta: "lv-dot--check",
  cancelada: "lv-dot--cancel",
};

export function Badge({
  tone = "neutral",
  children,
  dot = true,
  dotClassName,
  className,
  srLabel,
}: {
  tone?: StatusTone;
  children: ReactNode;
  dot?: boolean;
  dotClassName?: string;
  className?: string;
  srLabel?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-caption leading-none font-semibold whitespace-nowrap",
        toneClasses[tone],
        className,
      )}
    >
      {dot ? (
        <span aria-hidden="true" className={cn("size-1.5 rounded-pill", dotClasses[tone], dotClassName)} />
      ) : null}
      {srLabel ? <span className="sr-only">{srLabel}: </span> : null}
      {children}
    </span>
  );
}

export function StatusBadge({
  status,
  className,
  withSrLabel = false,
}: {
  status: WorkOrderDisplayStatus;
  className?: string;
  withSrLabel?: boolean;
}) {
  const config = STATUS_CONFIG[status];
  return (
    <Badge
      tone={config.tone}
      className={className}
      srLabel={withSrLabel ? "Status" : undefined}
      dot
      dotClassName={statusDotClass[status]}
    >
      {config.label}
    </Badge>
  );
}

export function QuoteStatusBadge({ status, className }: { status: QuoteStatus; className?: string }) {
  const config = QUOTE_STATUS_CONFIG[status];
  return (
    <Badge tone={config.tone} className={className}>
      {config.label}
    </Badge>
  );
}
