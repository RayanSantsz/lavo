import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "text" | "destructive" | "ghost";
type Size = "sm" | "md" | "lg";

const base =
  "relative isolate inline-flex cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-pill font-semibold whitespace-nowrap transition-fast select-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

const variants: Record<Variant, string> = {
  primary:
    "bg-primary text-on-primary shadow-e1 enabled:hover:bg-primary-hover",
  secondary:
    "border border-control-border bg-surface text-fg enabled:hover:border-accent enabled:hover:bg-foam",
  text: "px-3 text-accent enabled:hover:bg-accent-soft/60",
  destructive:
    "bg-danger text-on-danger shadow-e1 enabled:hover:bg-danger-hover",
  ghost: "text-fg-soft enabled:hover:bg-surface-hover enabled:hover:text-fg",
};

const sizes: Record<Size, string> = {
  sm: "min-h-11 px-4 text-body sm:min-h-9 sm:px-3",
  md: "min-h-11 px-6 text-body",
  lg: "min-h-12 px-7 text-subtitle",
};

function FoamMark() {
  return (
    <span className="lv-foam lv-foam--btn" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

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
      data-ripple=""
      className={cn(
        base,
        variants[variant],
        sizes[size],
        fullWidth && "w-full",
        loading && "lv-btn-loading pointer-events-none",
        className,
      )}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <>
          <FoamMark />
          <span className="invisible inline-flex items-center gap-2">
            {icon}
            {children}
          </span>
          <span className="sr-only">Carregando</span>
        </>
      ) : (
        <>
          {icon}
          {children}
        </>
      )}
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
      data-ripple=""
      aria-label={label}
      title={label}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(
        base,
        variants[variant],
        dimension,
        "shrink-0 p-0",
        loading && "lv-btn-loading pointer-events-none",
        className,
      )}
      {...props}
    >
      {loading ? <FoamMark /> : children}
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
