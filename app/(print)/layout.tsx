import type { ReactNode } from "react";

/**
 * Layout próprio da folha de impressão: sem sidebar, sem topbar, sem navegação.
 * A rota vive fora do grupo (app) justamente para não herdar o AppShell.
 */
export default function PrintLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas print:bg-surface">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 print:max-w-none print:px-0 print:py-0">{children}</div>
    </div>
  );
}
