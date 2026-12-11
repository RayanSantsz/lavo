"use client";

import { useState } from "react";
import { Bell, ChevronDown } from "lucide-react";
import type { Role } from "@/domain/entities";
import { Avatar } from "@/components/ui/avatar";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Dropdown, DropdownContent, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { DropdownLink } from "@/components/ui/dropdown-link";
import { GlobalSearch } from "@/components/feature/shell/global-search";
import { ROLE_LABEL } from "@/domain/permissions";
import { signOutAction } from "@/server/actions/auth";
import { LogoMark } from "@/components/ui/logo";
import { cn } from "@/lib/cn";

export interface ShellAlert {
  label: string;
  href: string;
  count: number;
}

export function Topbar({
  user,
  tenantName,
  alerts = [],
  onOpenMenu,
  compact = false,
}: {
  user: { name: string; email: string; role: Role };
  tenantName: string;
  alerts?: ShellAlert[];
  onOpenMenu: () => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const total = alerts.reduce((sum, alert) => sum + alert.count, 0);

  return (
    <header className="relative z-sticky flex h-[68px] items-center gap-3 px-4 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Abrir menu"
        className="flex size-11 items-center justify-center rounded-pill text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg desk:hidden"
      >
        <LogoMark size={26} />
      </button>

      <div className={cn("min-w-0 flex-1", compact && "lg:max-w-none")}>
        {!compact ? <GlobalSearch /> : <span className="sr-only">Início</span>}
      </div>

      <ThemeToggle />

      <div className="relative">
        <Dropdown open={open} onOpenChange={setOpen}>
          <DropdownTrigger asChild>
            <button
              type="button"
              aria-label={`Notificações${total > 0 ? ` (${total})` : ""}`}
              className="relative flex size-11 items-center justify-center rounded-pill border border-border bg-surface text-fg-soft shadow-e1 transition-fast hover:border-border-strong hover:text-fg"
            >
              <Bell className="size-5" strokeWidth={1.8} aria-hidden="true" />
              {total > 0 ? (
                <span className="absolute top-2.5 right-3 size-2 rounded-pill bg-accent-bright ring-2 ring-surface" />
              ) : null}
            </button>
          </DropdownTrigger>
          <DropdownContent align="end" className="w-80">
            <div className="px-3 py-2">
              <p className="text-subtitle font-bold text-fg">Notificações</p>
              <p className="text-caption text-fg-muted">Pendências da operação</p>
            </div>
            <DropdownSeparator />
            {alerts.length === 0 ? (
              <p className="px-3 py-4 text-body text-fg-soft">Tudo em dia por aqui.</p>
            ) : (
              alerts.map((alert) => (
                <DropdownLink key={alert.href} href={alert.href}>
                  <span className="flex w-full items-center justify-between gap-3">
                    <span>{alert.label}</span>
                    <span className="rounded-pill bg-accent-soft px-2 py-0.5 text-caption font-bold text-accent">
                      {alert.count}
                    </span>
                  </span>
                </DropdownLink>
              ))
            )}
          </DropdownContent>
        </Dropdown>
      </div>

      <Dropdown>
        <DropdownTrigger asChild>
          <button
            type="button"
            aria-label="Menu do usuário"
            className="flex min-h-11 items-center gap-2 rounded-pill pr-1 transition-fast hover:bg-surface-hover"
          >
            <Avatar name={user.name} size="md" className="bg-accent-soft text-accent" />
            <span className="hidden text-left sm:block">
              <span className="block text-caption font-semibold text-fg">{tenantName}</span>
            </span>
            <ChevronDown className="size-4 text-fg-muted" aria-hidden="true" />
          </button>
        </DropdownTrigger>
        <DropdownContent className="w-60">
          <div className="px-3 py-2">
            <p className="truncate text-body font-semibold text-fg">{user.name}</p>
            <p className="truncate text-caption text-fg-muted">{user.email}</p>
            <p className="mt-1 text-caption text-accent">{ROLE_LABEL[user.role]}</p>
          </div>
          <DropdownSeparator />
          <DropdownLink href="/configuracoes">Configurações</DropdownLink>
          <DropdownLink href="/assinatura">Plano e assinatura</DropdownLink>
          <DropdownSeparator />
          <form action={signOutAction}>
            <button
              type="submit"
              className="flex min-h-11 w-full cursor-pointer items-center rounded-field px-3 text-left text-body text-danger outline-none transition-fast hover:bg-tone-danger sm:min-h-9"
            >
              Sair
            </button>
          </form>
        </DropdownContent>
      </Dropdown>
    </header>
  );
}
