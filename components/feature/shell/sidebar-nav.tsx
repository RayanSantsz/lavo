"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, HelpCircle, LogOut, Settings, CreditCard } from "lucide-react";
import type { Role, ServiceLine } from "@/domain/entities";
import { Avatar } from "@/components/ui/avatar";
import { LogoMark } from "@/components/ui/logo";
import { NavIcon } from "@/components/ui/nav-icon";
import { Dropdown, DropdownContent, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { DropdownLink } from "@/components/ui/dropdown-link";
import { navGroupsForRole, navItem } from "@/lib/nav";
import type { NavKey } from "@/messages/pt-BR";
import { ROLE_LABEL } from "@/domain/permissions";
import { cn } from "@/lib/cn";
import { signOutAction } from "@/server/actions/auth";

interface SidebarProps {
  user: { name: string; email: string; role: Role };
  tenantName: string;
  planLabel: string;
  segments?: ServiceLine[];
  usage?: { workOrders: number; limit: number };
  onNavigate?: () => void;
  className?: string;
}

/** Ordem visual da galeria de telas: operação primeiro, conta no fim. */
const ORDER = ["home", "schedule", "customers", "quotes", "orders", "deliveries", "finance", "stock", "reports"] as const;

export function SidebarNav({ user, tenantName, segments, onNavigate, className }: SidebarProps) {
  const pathname = usePathname();
  const groups = navGroupsForRole(user.role, segments);
  const items = groups.flatMap((group) => group.items);
  const ordered = [...ORDER.filter((key) => items.includes(key)), ...items.filter((key) => !ORDER.includes(key as (typeof ORDER)[number]))];
  const account = ordered.filter((key) => key === "settings" || key === "billing") as NavKey[];
  const main = ordered.filter((key) => !account.includes(key));

  function isActive(href: string) {
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className={cn("flex h-full flex-col bg-sidebar text-sidebar-text", className)}>
      <div className="flex h-20 shrink-0 items-center gap-3 px-5">
        <Link href="/" className="flex items-center gap-3 rounded-field" aria-label="Lavô — início" onClick={onNavigate}>
          <LogoMark size={34} className="text-accent-bright" />
          <span className="text-brand leading-none font-extrabold tracking-[-0.04em] text-white">Lavô</span>
        </Link>
      </div>

      <nav aria-label="Menu principal" className="sidebar-scroll flex-1 overflow-x-hidden overflow-y-auto px-3 pb-4">
        <ul className="flex flex-col gap-0.5">
          {main.map((key) => {
            const item = navItem(key);
            const active = isActive(item.href);
            return (
              <li key={key}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex min-h-11 items-center gap-3 rounded-field px-3 text-body transition-fast",
                    active
                      ? "bg-sidebar-active font-semibold text-white"
                      : "font-medium text-sidebar-text hover:bg-sidebar-hover hover:text-white",
                  )}
                >
                  <NavIcon
                    name={item.icon}
                    className={cn("size-5 shrink-0", active ? "text-accent-bright" : "text-sidebar-text group-hover:text-white")}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="my-3 h-px bg-white/10" role="presentation" />

        <ul className="flex flex-col gap-0.5">
          {account.map((key) => {
            const item = navItem(key);
            const active = isActive(item.href);
            return (
              <li key={key}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex min-h-11 items-center gap-3 rounded-field px-3 text-body transition-fast",
                    active
                      ? "bg-sidebar-active font-semibold text-white"
                      : "font-medium text-sidebar-text hover:bg-sidebar-hover hover:text-white",
                  )}
                >
                  <NavIcon
                    name={item.icon}
                    className={cn("size-5 shrink-0", active ? "text-accent-bright" : "text-sidebar-text group-hover:text-white")}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="shrink-0 px-3 pb-3">
        <Link
          href="/ajuda"
          onClick={onNavigate}
          className="flex min-h-11 items-center gap-3 rounded-field px-3 text-body font-medium text-sidebar-muted transition-fast hover:bg-sidebar-hover hover:text-white"
        >
          <HelpCircle className="size-5" strokeWidth={1.8} aria-hidden="true" />
          Ajuda
        </Link>
        <div className="my-2 h-px bg-white/10" role="presentation" />

        <Dropdown>
          <DropdownTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-3 rounded-field px-2 py-2 text-left transition-fast hover:bg-sidebar-hover"
            >
              <Avatar name={tenantName} size="md" className="bg-white/10 text-white" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold text-white">{tenantName}</span>
                <span className="block truncate text-caption text-sidebar-muted">{ROLE_LABEL[user.role]}</span>
              </span>
              <ChevronDown className="size-4 text-sidebar-muted" aria-hidden="true" />
            </button>
          </DropdownTrigger>
          <DropdownContent align="start" className="w-60">
            <div className="px-3 py-2">
              <p className="truncate text-body font-semibold text-fg">{user.name}</p>
              <p className="truncate text-caption text-fg-muted">{user.email}</p>
            </div>
            <DropdownSeparator />
            <DropdownLink href="/configuracoes" icon={<Settings />}>
              Configurações
            </DropdownLink>
            <DropdownLink href="/assinatura" icon={<CreditCard />}>
              Plano e assinatura
            </DropdownLink>
            <DropdownSeparator />
            <form action={signOutAction}>
              <button
                type="submit"
                className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-field px-3 text-left text-body text-danger outline-none transition-fast hover:bg-tone-danger sm:min-h-9"
              >
                <LogOut className="size-4" aria-hidden="true" />
                Sair da conta
              </button>
            </form>
          </DropdownContent>
        </Dropdown>
      </div>
    </div>
  );
}
