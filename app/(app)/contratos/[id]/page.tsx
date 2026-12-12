import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarClock, FileCheck2, Printer, Wind } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getMaintenanceContractDetail } from "@/server/data/queries";
import {
  BILLING_MODE_LABEL,
  CONTRACT_STATUS_LABEL,
  FREQUENCY_LABEL,
  VISIT_STATUS_LABEL,
  contractMonthlyCents,
} from "@/domain/contracts";
import { workOrderNumberLabel } from "@/domain/quote";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import { ContractActions } from "@/components/feature/contracts/contract-actions";
import { formatBRL, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Contrato" };

const STATUS_TONE = { ativa: "success", suspensa: "warning", encerrada: "neutral" } as const;
const VISIT_TONE = { prevista: "neutral", agendada: "info", concluida: "success", atrasada: "danger", cancelada: "neutral" } as const;

export default async function ContractDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const detail = await getMaintenanceContractDetail(user.tenantId, id);
  if (!detail) notFound();
  const { contract, customer, site, equipment, visits, invoices, orders } = detail;
  const canWrite = can(user.role, "contracts:write");
  const planned = visits.find(
    (visit) => (visit.status === "prevista" || visit.status === "atrasada") && !visit.workOrderId,
  );
  const upcoming = visits.find(
    (visit) => visit.status === "agendada" || visit.status === "prevista" || visit.status === "atrasada",
  );
  const nextVisit = upcoming?.dueDate ?? contract.nextVisitAt;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <Link
            href="/contratos"
            aria-label="Voltar para contratos"
            className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg print:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-title font-extrabold text-fg">Contrato {contract.code}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone={STATUS_TONE[contract.status]} dot>{CONTRACT_STATUS_LABEL[contract.status]}</Badge>
              <Badge tone="accent" dot={false}>{FREQUENCY_LABEL[contract.frequency]}</Badge>
              {contract.pmocEnabled ? <Badge tone="neutral" dot={false}>PMOC</Badge> : null}
            </div>
          </div>
          {canWrite ? (
            <div className="hidden shrink-0 flex-wrap gap-2 sm:flex">
              <LinkButton href={`/contratos/${contract.id}/editar`} variant="secondary" size="sm">Editar</LinkButton>
              <ContractActions contractId={contract.id} code={contract.code} status={contract.status} hasPlannedVisit={Boolean(planned)} />
            </div>
          ) : null}
        </div>
        {canWrite ? (
          <div className="flex flex-wrap gap-2 sm:hidden">
            <LinkButton href={`/contratos/${contract.id}/editar`} variant="secondary" size="sm">Editar</LinkButton>
            <ContractActions contractId={contract.id} code={contract.code} status={contract.status} hasPlannedVisit={Boolean(planned)} />
          </div>
        ) : null}
      </header>

      <section className="card-surface grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 xl:grid-cols-6">
        <div>
          <p className="text-caption text-fg-muted">Cliente</p>
          <Link href={`/clientes/${customer.id}`} className="mt-0.5 block truncate font-semibold text-fg hover:text-accent">{customer.name}</Link>
        </div>
        <div><p className="text-caption text-fg-muted">Local</p><p className="mt-0.5 truncate font-semibold text-fg">{site?.label ?? "—"}</p></div>
        <div><p className="text-caption text-fg-muted">Equipamentos</p><p className="mt-0.5 font-semibold text-fg tabular">{equipment.length}</p></div>
        <div><p className="text-caption text-fg-muted">Início</p><p className="mt-0.5 font-semibold text-fg tabular">{formatDate(contract.startDate)}</p></div>
        <div><p className="text-caption text-fg-muted">Próxima visita</p><p className="mt-0.5 font-semibold text-fg tabular">{nextVisit ? formatDate(nextVisit) : "—"}</p></div>
        <div><p className="text-caption text-fg-muted">Valor</p><p className="mt-0.5 font-semibold text-fg tabular">{formatBRL(contractMonthlyCents(contract))}<span className="block text-caption font-normal text-fg-muted">/mês</span></p></div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col gap-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg"><CalendarClock className="size-4 text-fg-soft" aria-hidden="true" />Visitas previstas</h2>
              <span className="text-caption text-fg-muted">{visits.length} no plano</span>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-body">
                <caption className="sr-only">Visitas do contrato</caption>
                <thead>
                  <tr className="border-b border-border text-caption text-fg-soft uppercase">
                    <th scope="col" className="py-2 pr-2 font-semibold">Competência</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Vencimento</th>
                    <th scope="col" className="px-2 py-2 font-semibold">Status</th>
                    <th scope="col" className="py-2 pl-2 font-semibold">OS</th>
                  </tr>
                </thead>
                <tbody>
                  {visits.map((visit) => (
                    <tr key={visit.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-2 font-medium text-fg tabular">{visit.periodKey}</td>
                      <td className="px-2 py-2 text-fg-soft tabular">{formatDate(visit.dueDate)}</td>
                      <td className="px-2 py-2"><Badge tone={VISIT_TONE[visit.status]} dot={false}>{VISIT_STATUS_LABEL[visit.status]}</Badge></td>
                      <td className="py-2 pl-2">
                        {visit.workOrderId ? (
                          <Link href={`/ordens/${visit.workOrderId}`} className="text-caption font-semibold text-accent hover:underline">
                            {visit.orderNumber ? workOrderNumberLabel(visit.orderNumber) : "Abrir OS"}
                          </Link>
                        ) : (
                          <span className="text-caption text-fg-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg"><Wind className="size-4 text-fg-soft" aria-hidden="true" />Equipamentos cobertos</h2>
            <ul className="mt-3 divide-y divide-border">
              {equipment.map((unit) => (
                <li key={unit.id}>
                  <Link href={`/equipamentos/${unit.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span>
                      <span className="block font-semibold text-fg">{unit.brand} {unit.model}</span>
                      <span className="block text-caption text-fg-muted">{unit.environment ?? "Ambiente não informado"} · {unit.btu.toLocaleString("pt-BR")} BTUs</span>
                    </span>
                    <ArrowRight className="size-4 text-fg-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4">
            <h2 className="text-heading font-bold text-fg">Ordens de serviço do contrato</h2>
            {orders.length === 0 ? (
              <p className="mt-3 rounded-field border border-dashed border-border px-3 py-6 text-caption text-fg-muted">
                Nenhuma OS gerada. Use “Gerar próxima visita” para abrir o atendimento.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {orders.map((order) => (
                  <li key={order.id}>
                    <Link href={`/ordens/${order.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span>
                        <span className="block font-semibold text-fg">{workOrderNumberLabel(order.number)}</span>
                        <span className="block text-caption text-fg-soft">{formatDate(order.scheduledAt ?? order.createdAt)} · {formatBRL(order.totalCents)}</span>
                      </span>
                      <StatusBadge status={order.displayStatus} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg"><FileCheck2 className="size-4 text-fg-soft" aria-hidden="true" />Condições</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-body">
              <div><dt className="text-caption text-fg-muted">Frequência</dt><dd className="font-semibold text-fg">{FREQUENCY_LABEL[contract.frequency]}</dd></div>
              <div><dt className="text-caption text-fg-muted">Cobrança</dt><dd className="font-semibold text-fg">{BILLING_MODE_LABEL[contract.billingMode]}</dd></div>
              <div><dt className="text-caption text-fg-muted">Mensal</dt><dd className="font-semibold text-fg tabular">{contract.monthlyValueCents ? formatBRL(contract.monthlyValueCents) : "—"}</dd></div>
              <div><dt className="text-caption text-fg-muted">Por visita</dt><dd className="font-semibold text-fg tabular">{contract.perVisitValueCents ? formatBRL(contract.perVisitValueCents) : "—"}</dd></div>
              <div><dt className="text-caption text-fg-muted">Vigência</dt><dd className="font-semibold text-fg tabular">{formatDate(contract.startDate)}{contract.endDate ? ` – ${formatDate(contract.endDate)}` : ""}</dd></div>
              <div><dt className="text-caption text-fg-muted">PMOC</dt><dd className="font-semibold text-fg">{contract.pmocEnabled ? "Ativo" : "Não"}</dd></div>
            </dl>
            {contract.notes ? <p className="mt-3 border-t border-border pt-3 text-caption text-fg-soft">{contract.notes}</p> : null}
          </Card>

          {contract.pmocEnabled ? (
            <Card className="p-4">
              <h2 className="text-heading font-bold text-fg">Responsabilidade técnica</h2>
              <p className="mt-2 text-body font-semibold text-fg">{contract.technicalResponsibleName ?? "Não informado"}</p>
              <p className="text-caption text-fg-soft">{contract.technicalResponsibleDocument ?? "Registro não informado"}</p>
              <p className="text-caption text-fg-muted">ART: {contract.artNumber ?? "—"}</p>
              <Link href={`/contratos/${contract.id}/pmoc`} className="mt-3 inline-flex min-h-10 items-center gap-1.5 text-caption font-semibold text-accent hover:underline">
                <Printer className="size-3.5" aria-hidden="true" /> Relatório PMOC
              </Link>
            </Card>
          ) : null}

          <Card className="p-4">
            <h2 className="text-heading font-bold text-fg">Faturas do contrato</h2>
            {invoices.length === 0 ? (
              <p className="mt-2 text-caption text-fg-muted">Nenhuma fatura lançada.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {invoices.map((invoice) => (
                  <li key={invoice.id} className="flex items-center justify-between gap-2 py-2.5 text-body">
                    <span>
                      <span className="block font-medium text-fg tabular">{invoice.periodKey}</span>
                      <span className="block text-caption text-fg-muted">vence {formatDate(invoice.dueDate)}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold text-fg tabular">{formatBRL(invoice.amountCents)}</span>
                      <Badge tone={invoice.status === "paga" ? "success" : invoice.status === "vencida" ? "danger" : "warning"} dot={false}>
                        {invoice.status === "paga" ? "Paga" : invoice.status === "vencida" ? "Vencida" : "Aberta"}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
