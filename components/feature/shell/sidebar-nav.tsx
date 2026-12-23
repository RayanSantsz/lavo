"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, CreditCard, HelpCircle, LogOut, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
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
import { SignOutButton } from "@/components/feature/shell/sign-out-button";

interface SidebarProps {
  user: { name: string; email: string; role: Role };
  tenantName: string;
  planLabel: string;
  segments?: ServiceLine[];
  usage?: { workOrders: number; limit: number };
  onNavigate?: () => void;
  className?: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

/** Ordem visual da galeria de telas: operação primeiro, conta no fim. */
const ORDER = ["home", "schedule", "customers", "quotes", "orders", "deliveries", "finance", "stock", "reports"] as const;

export function SidebarNav({
  user,
  tenantName,
  segments,
  onNavigate,
  className,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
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
    <div
      className={cn(
        "lv-sidebar relative flex h-full flex-col overflow-hidden rounded-r-modal bg-sidebar text-sidebar-text shadow-e2",
        collapsed && "is-collapsed",
        className,
      )}
    >
      <div className="lv-sidebar__brand">
        <Link href="/" className="flex items-center gap-3 rounded-field" aria-label="Lavô — início" onClick={onNavigate}>
          <LogoMark size={34} className="text-accent-bright" />
          <span className="lv-side-label text-brand leading-none font-extrabold tracking-[-0.04em] text-white">
            Lavô
          </span>
        </Link>
      </div>

      <nav aria-label="Menu principal" className="lv-side-nav relative z-10 flex min-h-0 flex-1 flex-col overflow-x-hidden px-3 pb-2">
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
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "lv-side-item group",
                    active && "bg-sidebar-active font-semibold text-white",
                  )}
                >
                  <NavIcon
                    name={item.icon}
                    className={cn("size-5 shrink-0", active ? "text-accent-bright" : "text-sidebar-text group-hover:text-white")}
                  />
                  <span className="lv-side-label text-body">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="my-1.5 h-px bg-white/10" role="presentation" />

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
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "lv-side-item group",
                    active && "bg-sidebar-active font-semibold text-white",
                  )}
                >
                  <NavIcon
                    name={item.icon}
                    className={cn("size-5 shrink-0", active ? "text-accent-bright" : "text-sidebar-text group-hover:text-white")}
                  />
                  <span className="lv-side-label text-body">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {onToggleCollapse ? (
        <div className="relative z-10 flex px-3 pb-0.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            aria-pressed={collapsed}
            className={cn(
              "flex size-8 items-center justify-center rounded-field text-sidebar-muted transition-fast hover:bg-sidebar-hover hover:text-white",
              collapsed && "mx-auto",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      ) : null}

      <div className="lv-sidebar__footer shrink-0 px-3">
        <Link
          href="/ajuda"
          onClick={onNavigate}
          title={collapsed ? "Ajuda" : undefined}
          className="lv-side-item text-body font-medium text-sidebar-muted"
        >
          <HelpCircle className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span className="lv-side-label">Ajuda</span>
        </Link>
        <div className="my-1.5 h-px bg-white/10" role="presentation" />

        <Dropdown>
          <DropdownTrigger asChild>
            <button
              type="button"
              className={cn(
                "lv-side-account flex w-full items-center gap-3 rounded-field px-2 py-1 text-left transition-fast hover:bg-sidebar-hover",
                collapsed && "justify-center px-0",
              )}
            >
              <Avatar name={tenantName} size="sm" className="bg-white/10 text-white" />
              <span className="lv-side-hide min-w-0 flex-1">
                <span className="block truncate text-body font-semibold text-white">{tenantName}</span>
                <span className="block truncate text-caption text-sidebar-muted">{ROLE_LABEL[user.role]}</span>
              </span>
              <ChevronDown className="lv-side-hide size-4 text-sidebar-muted" aria-hidden="true" />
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
            <SignOutButton className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-field px-3 text-left text-body text-danger outline-none transition-fast hover:bg-tone-danger sm:min-h-9">
              <LogOut className="size-4" aria-hidden="true" />
              Sair da conta
            </SignOutButton>
          </DropdownContent>
        </Dropdown>
      </div>

      <div className="lv-side-waves" aria-hidden="true">
        <svg className="lv-side-wave lv-side-wave--back" viewBox="0 0 496 90" preserveAspectRatio="none">
          <path d="M0 46 Q 31 30 62 46 T 124 46 T 186 46 T 248 46 T 310 46 T 372 46 T 434 46 T 496 46 V90 H0Z" />
        </svg>
        <svg className="lv-side-wave lv-side-wave--front" viewBox="0 0 496 90" preserveAspectRatio="none">
          <path d="M0 40 Q 31 24 62 40 T 124 40 T 186 40 T 248 40 T 310 40 T 372 40 T 434 40 T 496 40 V90 H0Z" />
        </svg>
      </div>
    </div>
  );
}
