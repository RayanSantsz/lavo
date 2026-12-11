import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function TableWrap({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative w-full overflow-x-auto rounded-card border border-border bg-surface", className)}>
      {children}
    </div>
  );
}

export function Table({ children, caption, className }: { children: ReactNode; caption?: string; className?: string }) {
  return (
    <table className={cn("w-full border-collapse text-left text-body", className)}>
      {caption ? <caption className="sr-only">{caption}</caption> : null}
      {children}
    </table>
  );
}

export function THead({ children, className }: { children: ReactNode; className?: string }) {
  return <thead className={cn("border-b border-border bg-surface-sunken", className)}>{children}</thead>;
}

export function TBody({ children, className }: { children: ReactNode; className?: string }) {
  return <tbody className={className}>{children}</tbody>;
}

export function TR({
  children,
  className,
  interactive = false,
  ...props
}: ComponentPropsWithoutRef<"tr"> & { interactive?: boolean }) {
  return (
    <tr
      className={cn(
        "border-b border-border last:border-b-0",
        interactive && "transition-fast hover:bg-surface-hover/70",
        className,
      )}
      {...props}
    >
      {children}
    </tr>
  );
}

export function TH({
  children,
  className,
  align = "left",
  scope = "col",
}: {
  children: ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
  scope?: "col" | "row";
}) {
  return (
    <th
      scope={scope}
      className={cn(
        "px-4 py-3 text-caption font-semibold text-fg-soft",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function TD({
  children,
  className,
  align = "left",
  colSpan,
}: {
  children: ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={cn(
        "px-4 py-4 align-middle text-body text-fg-soft",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
    >
      {children}
    </td>
  );
}

export function TableEmpty({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center text-body text-fg-soft">
        {children}
      </td>
    </tr>
  );
}
