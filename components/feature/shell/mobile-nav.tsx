"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { NavIcon } from "@/components/ui/nav-icon";
import { isNavActive, navItem, MOBILE_NAV } from "@/lib/nav";
import { cn } from "@/lib/cn";

export function MobileNav() {
  const pathname = usePathname();
  const items = MOBILE_NAV.map((key) => ({ key, ...navItem(key) }));
  const shortLabel: Partial<Record<string, string>> = { orders: "Ordens" };

  return (
    <nav
      aria-label="Navegação rápida"
      className="fixed inset-x-0 bottom-0 z-sticky border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] desk:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-2">
        {items.slice(0, 2).map((item) => {
          const active = isNavActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-col items-center justify-center gap-1 rounded-field text-caption",
                  active ? "font-semibold text-accent" : "text-fg-soft",
                )}
              >
                <NavIcon name={item.icon} className="size-5" />
                {shortLabel[item.key] ?? item.label}
              </Link>
            </li>
          );
        })}

        <li className="flex justify-center">
          <Link
            href="/ordens/nova"
            aria-label="Nova OS"
            className="flex size-12 items-center justify-center rounded-pill bg-primary text-on-primary shadow-e2 transition-fast active:translate-y-px"
          >
            <Plus className="size-5" strokeWidth={2} aria-hidden="true" />
          </Link>
        </li>

        {items.slice(2).map((item) => {
          const active = isNavActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-col items-center justify-center gap-1 rounded-field text-caption",
                  active ? "font-semibold text-accent" : "text-fg-soft",
                )}
              >
                <NavIcon name={item.icon} className="size-5" />
                {shortLabel[item.key] ?? item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
