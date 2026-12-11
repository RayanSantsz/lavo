"use client";

import Link from "next/link";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function DropdownLink({
  href,
  children,
  icon,
  className,
}: {
  href: string;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <DropdownMenuPrimitive.Item asChild>
      <Link
        href={href}
        className={cn(
          "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-field px-3 text-body text-fg outline-none select-none data-[highlighted]:bg-surface-hover sm:min-h-9",
          className,
        )}
      >
        {icon ? <span className="shrink-0 text-current [&_svg]:size-4" aria-hidden="true">{icon}</span> : null}
        <span className="flex-1">{children}</span>
      </Link>
    </DropdownMenuPrimitive.Item>
  );
}
