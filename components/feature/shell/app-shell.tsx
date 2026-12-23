"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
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

const COLLAPSED_KEY = "lavo:sidebar-recolhida";
const MOBILE_MENU_ID = "menu-principal-mobile";

export function AppShell({ user, tenantName, planLabel, segments, usage, alerts = [], children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuReturnFocus = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const isDashboard = pathname === "/";

  function openMenu() {
    menuReturnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : menuButtonRef.current;
    setMenuOpen(true);
  }

  function restoreMenuFocus(event: Event) {
    event.preventDefault();
    (menuReturnFocus.current ?? menuButtonRef.current)?.focus();
  }

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      /* armazenamento indisponível: mantém expandida */
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* armazenamento indisponível: mantém só na sessão */
      }
      return next;
    });
  }

  return (
    <div className="lv-shell min-h-dvh bg-canvas" data-collapsed={collapsed ? "true" : "false"}>
      <aside className="sticky top-0 hidden h-dvh desk:block">
        <SidebarNav
          user={user}
          tenantName={tenantName}
          planLabel={planLabel}
          segments={segments}
          usage={usage}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
        />
      </aside>

      <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-drawer animate-fade-in bg-overlay" />
          <DialogPrimitive.Content
            id={MOBILE_MENU_ID}
            onCloseAutoFocus={restoreMenuFocus}
            className="lv-drawer lv-drawer--left fixed inset-y-0 left-0 z-drawer flex w-[min(288px,85vw)] flex-col bg-sidebar shadow-e3 focus:outline-none"
          >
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
              className="rounded-none shadow-none"
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="lv-shell__main">
        <Topbar
          user={user}
          tenantName={tenantName}
          alerts={alerts}
          onOpenMenu={openMenu}
          compact={isDashboard}
        />
        <main id="conteudo" className="mx-auto w-full max-w-[1400px] px-4 pb-28 sm:px-6 desk:px-8 desk:pb-12">
          {children}
        </main>
      </div>

      <MobileNav
        menuId={MOBILE_MENU_ID}
        menuOpen={menuOpen}
        onOpenMenu={openMenu}
        menuButtonRef={menuButtonRef}
      />
    </div>
  );
}
