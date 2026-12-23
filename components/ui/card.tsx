import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Card({
  children,
  className,
  as: Component = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
}) {
  return <Component className={cn("card-surface", className)}>{children}</Component>;
}

export function CardHeader({
  title,
  description,
  action,
  icon,
  className,
  level = 2,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  const Icon = icon;
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon ? <Icon className="mt-0.5 size-5 shrink-0 text-fg-soft" strokeWidth={1.8} aria-hidden="true" /> : null}
        <div className="min-w-0">
          <Heading className="text-heading font-bold text-fg">{title}</Heading>
          {description ? <p className="mt-0.5 text-caption text-fg-soft">{description}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

type TrendDirection = "up" | "down" | "flat";
type TrendSentiment = "good" | "bad" | "neutral";

export interface KpiCardProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  trend?: { text: string; direction: TrendDirection; sentiment: TrendSentiment };
  footnote?: string;
  href?: string;
  className?: string;
}

export function KpiCard({ label, value, icon: Icon, trend, footnote, href, className }: KpiCardProps) {
  const trendColor =
    trend?.sentiment === "good" ? "text-success" : trend?.sentiment === "bad" ? "text-danger" : "text-fg-soft";
  const TrendIcon = trend?.direction === "up" ? ArrowUpRight : trend?.direction === "down" ? ArrowDownRight : Minus;

  const content = (
    <div className="flex items-start gap-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent">
        <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-fg-soft">{label}</p>
        <p className="mt-0.5 text-display leading-tight tabular">{value}</p>
        {trend ? (
          <p className={cn("mt-1.5 inline-flex items-center gap-1 text-caption font-medium", trendColor)}>
            <TrendIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
            {trend.text}
          </p>
        ) : footnote ? (
          <p className="mt-1.5 text-caption text-fg-muted">{footnote}</p>
        ) : null}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          "card-surface block p-5 transition-fast hover:-translate-y-0.5 hover:border-border-strong hover:shadow-e2 focus-visible:outline-2",
          className,
        )}
      >
        {content}
      </Link>
    );
  }

  return <div className={cn("card-surface p-5", className)}>{content}</div>;
}
