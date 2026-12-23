"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Plus } from "lucide-react";
import type { RefObject } from "react";
import { NavIcon } from "@/components/ui/nav-icon";
import { isNavActive, navItem, MOBILE_NAV } from "@/lib/nav";
import { cn } from "@/lib/cn";

export function MobileNav({
  menuId,
  menuOpen = false,
  onOpenMenu,
  menuButtonRef,
}: {
  menuId?: string;
  menuOpen?: boolean;
  onOpenMenu?: () => void;
  menuButtonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const pathname = usePathname();
  const items = MOBILE_NAV.map((key) => ({ key, ...navItem(key) }));
  const shortLabel: Partial<Record<string, string>> = { orders: "Ordens" };

  const itemClass = (active: boolean) =>
    cn(
      "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-field px-1 text-caption transition-fast",
      active ? "bg-accent-soft font-semibold text-accent" : "text-fg-soft",
    );

  return (
    <nav
      aria-label="Navegação rápida"
      className="fixed inset-x-0 bottom-0 z-sticky border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-e2 desk:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-lg grid-cols-6 items-center px-1">
        {items.slice(0, 2).map((item) => {
          const active = isNavActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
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
            className="relative isolate flex size-11 items-center justify-center overflow-hidden rounded-pill bg-primary text-on-primary shadow-e2 transition-fast active:scale-[0.98]"
          >
            <Plus className="size-5" strokeWidth={2} aria-hidden="true" />
          </Link>
        </li>

        {items.slice(2).map((item) => {
          const active = isNavActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                <NavIcon name={item.icon} className="size-5" />
                {shortLabel[item.key] ?? item.label}
              </Link>
            </li>
          );
        })}

        <li>
          <button
            ref={menuButtonRef}
            type="button"
            onClick={onOpenMenu}
            aria-label={menuOpen ? "Fechar menu completo" : "Abrir menu completo"}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            className={cn(
              "flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-field px-1 text-caption transition-fast",
              menuOpen ? "bg-accent-soft font-semibold text-accent" : "text-fg-soft",
            )}
          >
            <Menu className="size-5" strokeWidth={1.8} aria-hidden="true" />
            Mais
          </button>
        </li>
      </ul>
    </nav>
  );
}
