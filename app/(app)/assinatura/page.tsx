import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronLeft, CreditCard, Download, FileText, Users } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getBilling } from "@/server/data/queries";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { PlanPicker } from "@/components/feature/billing/plan-picker";
import { formatBRL, formatDate } from "@/lib/format";
import { limitLabel } from "@/domain/plans";
import { CancelSubscriptionButton } from "@/components/feature/billing/cancel-subscription";

export const metadata: Metadata = { title: "Plano e assinatura" };

export default async function BillingPage() {
  const user = await requireUser();
  const billing = await getBilling(user.tenantId);
  if (!billing) return null;
  const { subscription, plan, usage, plans } = billing;
  const trialDays = Math.max(
    0,
    Math.ceil((new Date(subscription.cycleEnd).getTime() - Date.now()) / 86_400_000),
  );
  const isTrial = subscription.status === "trial";

  return (
    <div className="flex flex-col gap-5 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/configuracoes" className="inline-flex items-center gap-1 text-caption font-semibold text-fg-muted hover:text-fg">
            <ChevronLeft className="size-4" aria-hidden="true" />
            Configurações
          </Link>
          <h1 className="mt-1 text-display font-extrabold tracking-[-0.03em] text-fg">Plano e assinatura</h1>
        </div>
        <div className="inline-flex items-center gap-3 rounded-field border border-border bg-surface px-4 py-2.5">
          <FileText className="size-4 text-fg-soft" aria-hidden="true" />
          <span className="text-body font-semibold text-fg">{billing.tenant.name}</span>
          <Badge tone="accent">{plan.name}</Badge>
        </div>
      </div>

      {isTrial ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-field bg-accent-soft text-accent">
              <CalendarDays className="size-6" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-[260px] flex-1">
              <p className="text-heading font-bold text-fg">
                Teste grátis termina em {trialDays} {trialDays === 1 ? "dia" : "dias"}
              </p>
              <p className="mt-0.5 text-body text-fg-soft">
                Aproveite todos os recursos do plano <strong className="text-fg">{plan.name}</strong>. Escolha um plano
                para continuar usando o Lavô sem interrupções.
              </p>
            </div>
            <div className="w-full max-w-[220px] shrink-0">
              <div className="flex items-center justify-between gap-2 text-caption text-fg-soft">
                <span>Período de teste</span>
                <span className="tabular">{Math.max(0, 14 - trialDays)} de 14 dias</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-pill bg-surface-sunken">
                <div
                  className="h-full rounded-pill bg-accent"
                  style={{ width: `${Math.min(100, Math.round(((14 - trialDays) / 14) * 100))}%` }}
                />
              </div>
            </div>
            <Button className="shrink-0">Escolher plano</Button>
          </div>
        </Card>
      ) : null}

      <PlanPicker plans={plans} currentCode={subscription.plan} />

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-field bg-surface-sunken text-accent">
              <CreditCard className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div>
              <p className="text-body font-bold text-fg">Forma de pagamento</p>
              <p className="text-caption text-fg-soft">Pix ou cartão de crédito</p>
            </div>
          </div>
          <Button variant="secondary" size="sm">
            Atualizar forma de pagamento
          </Button>
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-field bg-surface-sunken text-accent">
              <CalendarDays className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div>
              <p className="text-body font-bold text-fg">Próxima cobrança</p>
              <p className="text-caption text-fg-soft">{formatDate(subscription.cycleEnd)}</p>
            </div>
          </div>
          <Badge tone={isTrial ? "accent" : "success"}>{isTrial ? "Durante o teste" : "Ativa"}</Badge>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <Card className="p-5 sm:p-6">
          <CardHeader icon={Users} title="Uso do plano" />
          <div className="mt-4 flex flex-col gap-4">
            <div>
              <div className="flex items-center justify-between text-body">
                <span className="text-fg-soft">Ordens no mês</span>
                <span className="font-semibold text-fg tabular">
                  {usage.workOrders} de {limitLabel(plan.limits.workOrdersPerMonth)}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-pill bg-surface-sunken">
                <div
                  className="h-full rounded-pill bg-accent"
                  style={{ width: `${Math.min(100, plan.limits.workOrdersPerMonth >= 9999 ? 12 : usage.workOrdersPercent)}%` }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-field border border-border bg-surface-sunken p-3">
                <p className="text-caption text-fg-soft">Usuários</p>
                <p className="text-body font-bold text-fg tabular">
                  {usage.users} de {plan.limits.users}
                </p>
              </div>
              <div className="rounded-field border border-border bg-surface-sunken p-3">
                <p className="text-caption text-fg-soft">Armazenamento</p>
                <p className="text-body font-bold text-fg tabular">
                  {usage.storageMb} MB de {plan.limits.storageGb} GB
                </p>
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <div className="p-5 pb-0 sm:p-6 sm:pb-0">
            <CardHeader icon={FileText} title="Faturas" action={<span className="text-caption text-fg-muted">Histórico</span>} />
          </div>
          <ul className="mt-2 flex flex-col divide-y divide-border px-5 pb-2 sm:px-6">
            {subscription.invoices.length === 0 ? (
              <li className="py-4 text-body text-fg-soft">Nenhuma fatura emitida ainda.</li>
            ) : (
              subscription.invoices.map((invoice) => (
                <li key={invoice.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-body font-semibold text-fg">{formatDate(invoice.dueDate)}</p>
                    <Badge tone={invoice.status === "paga" ? "success" : invoice.status === "vencida" ? "danger" : "warning"}>
                      {invoice.status === "paga" ? "Paga" : invoice.status === "aberta" ? "Em aberto" : "Vencida"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-body font-semibold text-fg tabular">{formatBRL(invoice.amountCents)}</span>
                    <button
                      type="button"
                      aria-label={`Baixar fatura de ${formatDate(invoice.dueDate)}`}
                      className="flex size-9 items-center justify-center rounded-field border border-border text-fg-soft hover:bg-surface-hover"
                    >
                      <Download className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))
            )}
          </ul>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/configuracoes" variant="secondary" icon={<Users className="size-4" aria-hidden="true" />}>
            Gerenciar equipe
          </LinkButton>
          <CancelSubscriptionButton />
        </div>
        <p className="text-caption text-fg-muted">Valores ilustrativos de demonstração. Cobrança real será conectada ao provedor.</p>
      </div>
    </div>
  );
}
