import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";

export function LinkButton({
  href,
  children,
  variant = "primary",
  size = "md",
  className,
  icon,
  fullWidth,
  ...rest
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "text" | "destructive" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
  icon?: ReactNode;
  fullWidth?: boolean;
  target?: string;
  rel?: string;
  "aria-label"?: string;
}) {
  return (
    <Link href={href} className={buttonClasses({ variant, size, className: `${fullWidth ? "w-full" : ""} ${className ?? ""}` })} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
