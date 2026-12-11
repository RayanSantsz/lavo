import { Loader2 } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "text" | "destructive" | "ghost";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-pill font-semibold whitespace-nowrap transition-fast cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 select-none";

const variants: Record<Variant, string> = {
  primary:
    "bg-primary text-on-primary shadow-e1 hover:bg-primary-hover active:translate-y-px disabled:hover:bg-primary",
  secondary:
    "border border-control-border bg-surface text-fg hover:bg-surface-hover active:translate-y-px",
  text: "text-accent hover:bg-accent-soft/60 px-3",
  destructive:
    "bg-danger text-on-danger shadow-e1 hover:bg-danger-hover active:translate-y-px",
  ghost: "text-fg-soft hover:bg-surface-hover hover:text-fg",
};

const sizes: Record<Size, string> = {
  sm: "min-h-11 px-4 text-body sm:min-h-9 sm:px-3",
  md: "min-h-11 px-6 text-body",
  lg: "min-h-12 px-7 text-subtitle",
};

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  fullWidth,
  className,
  children,
  disabled,
  type = "button",
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(base, variants[variant], sizes[size], fullWidth && "w-full", className)}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
      {loading ? <span className="sr-only">Carregando</span> : null}
    </button>
  );
}

export interface IconButtonProps extends ComponentPropsWithRef<"button"> {
  label: string;
  variant?: "ghost" | "secondary" | "primary";
  size?: "sm" | "md";
  loading?: boolean;
}

export function IconButton({
  label,
  variant = "ghost",
  size = "md",
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ref,
  ...props
}: IconButtonProps) {
  const dimension = size === "sm" ? "size-11 sm:size-9" : "size-11";
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(
        base,
        variants[variant],
        dimension,
        "shrink-0 p-0",
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : children}
    </button>
  );
}

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: Variant;
  size?: Size;
  className?: string;
} = {}) {
  return cn(base, variants[variant], sizes[size], className);
}
