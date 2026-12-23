import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getBilling, getDashboard } from "@/server/data/queries";
import { can, orderReadScope } from "@/domain/permissions";
import { AppShell } from "@/components/feature/shell/app-shell";

export const metadata: Metadata = {
  title: { default: "Início", template: "%s · Lavô" },
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [billing, dashboard] = await Promise.all([
    getBilling(user.tenantId),
    getDashboard(user.tenantId, orderReadScope(user.role, user.id)),
  ]);
  if (!billing) redirect("/entrar");
  if (billing.tenant.onboardingCompleted === false) redirect("/onboarding");

  const canFinance = can(user.role, "finance:read");
  const alerts = [
    { label: "Orçamentos pendentes de resposta", href: "/orcamentos?status=enviado", count: dashboard.pendingQuotes },
    ...(canFinance
      ? [{ label: "Pagamentos em atraso", href: "/financeiro", count: dashboard.overduePayments }]
      : []),
    { label: "Itens com estoque baixo", href: "/estoque", count: dashboard.lowStock.length },
  ].filter((alert) => alert.count > 0);

  return (
    <AppShell
      user={{ name: user.name, email: user.email, role: user.role }}
      tenantName={billing.tenant.name}
      planLabel={`Plano ${billing.plan.name}`}
      segments={dashboard.segments}
      usage={{
        workOrders: billing.usage.workOrders,
        limit: billing.plan.limits.workOrdersPerMonth,
      }}
      alerts={alerts}
    >
      {children}
    </AppShell>
  );
}
