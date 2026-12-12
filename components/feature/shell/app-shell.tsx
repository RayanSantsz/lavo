"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { Role, ServiceLine } from "@/domain/entities";
import { SidebarNav } from "@/components/feature/shell/sidebar-nav";
import { MobileNav } from "@/components/feature/shell/mobile-nav";
import { Topbar, type ShellAlert } from "@/components/feature/shell/topbar";

interface AppShellProps {
  user: { name: string; email: string; role: Role };
  tenantName: string;
  planLabel: string;
  segments?: ServiceLine[];
  usage?: { workOrders: number; limit: number };
  alerts?: ShellAlert[];
  children: ReactNode;
}

export function AppShell({ user, tenantName, planLabel, segments, usage, alerts = [], children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const isDashboard = pathname === "/";

  return (
    <div className="min-h-dvh bg-canvas">
      <aside className="fixed inset-y-0 left-0 hidden w-[236px] desk:block">
        <SidebarNav user={user} tenantName={tenantName} planLabel={planLabel} segments={segments} usage={usage} />
      </aside>

      <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-drawer animate-fade-in bg-overlay" />
          <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-drawer flex w-[280px] max-w-[85vw] animate-drawer-in flex-col bg-sidebar shadow-e3 focus:outline-none">
            <DialogPrimitive.Title className="sr-only">Menu principal</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              Navegação entre os módulos do Lavô.
            </DialogPrimitive.Description>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Fechar menu"
                className="absolute top-4 right-2 z-10 flex size-11 items-center justify-center rounded-pill text-sidebar-muted hover:bg-sidebar-hover hover:text-white"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
            <SidebarNav
              user={user}
              tenantName={tenantName}
              planLabel={planLabel}
              segments={segments}
              usage={usage}
              onNavigate={() => setMenuOpen(false)}
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="desk:pl-[236px]">
        <Topbar
          user={user}
          tenantName={tenantName}
          alerts={alerts}
          onOpenMenu={() => setMenuOpen(true)}
          compact={isDashboard}
        />
        <main id="conteudo" className="mx-auto w-full max-w-[1400px] px-4 pb-28 sm:px-6 desk:px-8 desk:pb-12">
          {children}
        </main>
      </div>

      <MobileNav />
    </div>
  );
}

