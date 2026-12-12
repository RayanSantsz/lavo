import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarClock, FileCheck2, Plus, Search } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { listMaintenanceContracts } from "@/server/data/queries";
import {
  BILLING_MODE_LABEL,
  CONTRACT_STATUS_LABEL,
  FREQUENCY_LABEL,
  contractMonthlyCents,
} from "@/domain/contracts";
import { can } from "@/domain/permissions";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import { formatBRL, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Contratos" };

const STATUS_TONE = { ativa: "success", suspensa: "warning", encerrada: "neutral" } as const;

export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const result = await listMaintenanceContracts(user.tenantId, { q: params.q, status: params.status });
  const canWrite = can(user.role, "contracts:write");
  const active = result.items.filter((contract) => contract.status === "ativa");
  const mrr = active.reduce(
    (sum, contract) =>
      sum +
      contractMonthlyCents({
        billingMode: contract.billingMode,
        monthlyValueCents: contract.monthlyValueCents,
        perVisitValueCents: contract.perVisitValueCents,
        frequency: contract.frequency,
      }),
    0,
  );
  const dueSoon = active.filter((contract) => {
    if (!contract.nextVisitAt) return false;
    return new Date(contract.nextVisitAt).getTime() <= Date.now() + 30 * 86_400_000;
  }).length;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-title font-extrabold text-fg">Contratos preventivos</h1>
          <p className="mt-1 text-body text-fg-soft">
            Recorrência de manutenção por cliente, com visitas previstas, PMOC e geração automática de OS.
          </p>
        </div>
        {canWrite ? (
          <LinkButton href="/contratos/novo" size="sm" icon={<Plus className="size-4" aria-hidden="true" />}>
            Novo contrato
          </LinkButton>
        ) : null}
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-caption text-fg-soft">Contratos ativos</p>
          <p className="mt-1 text-title font-extrabold text-fg tabular">{String(active.length).padStart(2, "0")}</p>
          <p className="text-caption text-fg-muted">{result.items.length} no total</p>
        </Card>
        <Card className="p-4">
          <p className="text-caption text-fg-soft">Receita recorrente</p>
          <p className="mt-1 text-title font-extrabold text-fg tabular">{formatBRL(mrr, { compact: true })}</p>
          <p className="text-caption text-fg-muted">equivalente mensal</p>
        </Card>
        <Card className="p-4">
          <p className="text-caption text-fg-soft">Visitas em 30 dias</p>
          <p className="mt-1 text-title font-extrabold text-fg tabular">{String(dueSoon).padStart(2, "0")}</p>
          <p className="text-caption text-fg-muted">preventivas previstas</p>
        </Card>
      </div>

      <Card className="p-4">
        <form className="flex flex-wrap items-end gap-2" method="get">
          <label className="flex min-w-56 flex-1 flex-col gap-1">
            <span className="text-caption font-semibold text-fg-soft">Buscar</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
              <input name="q" defaultValue={params.q ?? ""} placeholder="Código do contrato ou cliente" className="min-h-11 w-full rounded-field border border-control-border bg-surface py-2 pl-9 pr-3 text-body text-fg focus:border-accent focus:outline-2 focus:outline-accent" />
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-fg-soft">Status</span>
            <select name="status" defaultValue={params.status ?? "todos"} className="min-h-11 rounded-field border border-control-border bg-surface px-3 text-body text-fg">
              <option value="todos">Todos</option>
              <option value="ativa">Ativo</option>
              <option value="suspensa">Suspenso</option>
              <option value="encerrada">Encerrado</option>
            </select>
          </label>
          <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-pill bg-primary px-4 text-body font-semibold text-on-primary">
            Filtrar
          </button>
        </form>
      </Card>

      {result.items.length === 0 ? (
        <Card className="p-8 text-center">
          <FileCheck2 className="mx-auto size-8 text-fg-muted" strokeWidth={1.6} aria-hidden="true" />
          <p className="mt-3 text-subtitle font-bold text-fg">Nenhum contrato encontrado</p>
          <p className="mt-1 text-body text-fg-soft">Crie o primeiro contrato preventivo para organizar as visitas.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-body">
              <caption className="sr-only">Contratos preventivos</caption>
              <thead>
                <tr className="border-b border-border text-caption text-fg-soft uppercase">
                  <th scope="col" className="px-4 py-3 font-semibold">Contrato</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Cliente / local</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Frequência</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Equipamentos</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Próxima visita</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Valor</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((contract) => (
                  <tr key={contract.id} className="border-b border-border last:border-0 hover:bg-surface-hover/60">
                    <td className="px-4 py-3">
                      <Link href={`/contratos/${contract.id}`} className="font-semibold text-accent hover:underline">{contract.code}</Link>
                      <p className="text-caption text-fg-muted">{contract.pmocEnabled ? "PMOC ativo" : "Sem PMOC"}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-fg">{contract.customerName}</p>
                      <p className="text-caption text-fg-muted">{contract.siteLabel}</p>
                    </td>
                    <td className="px-3 py-3 text-fg-soft">{FREQUENCY_LABEL[contract.frequency]}<span className="block text-caption text-fg-muted">{BILLING_MODE_LABEL[contract.billingMode]}</span></td>
                    <td className="px-3 py-3 text-fg-soft tabular">{contract.equipmentCount}</td>
                    <td className="px-3 py-3 text-fg-soft tabular">
                      {contract.nextVisitAt ? (
                        <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" aria-hidden="true" />{formatDate(contract.nextVisitAt)}</span>
                      ) : "—"}
                    </td>
                    <td className="px-3 py-3 font-semibold text-fg tabular">
                      {formatBRL(contract.monthlyValueCents ?? contract.perVisitValueCents ?? 0)}
                      <span className="block text-caption font-normal text-fg-muted">{contract.billingMode === "mensal" ? "por mês" : contract.billingMode === "por_visita" ? "por visita" : "anual"}</span>
                    </td>
                    <td className="px-3 py-3"><Badge tone={STATUS_TONE[contract.status]} dot>{CONTRACT_STATUS_LABEL[contract.status]}</Badge></td>
                    <td className="px-3 py-3 text-right">
                      <Link href={`/contratos/${contract.id}`} className="inline-flex min-h-9 items-center gap-1 text-caption font-semibold text-accent hover:underline">
                        Abrir <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-border md:hidden">
            {result.items.map((contract) => (
              <li key={contract.id}>
                <Link href={`/contratos/${contract.id}`} className="flex items-start justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold text-fg">{contract.code} · {contract.customerName}</span>
                    <span className="block truncate text-caption text-fg-soft">{contract.siteLabel} · {contract.equipmentCount} equipamento(s)</span>
                    <span className="block text-caption text-fg-muted">{FREQUENCY_LABEL[contract.frequency]} · próxima {contract.nextVisitAt ? formatDate(contract.nextVisitAt) : "a definir"}</span>
                  </span>
                  <Badge tone={STATUS_TONE[contract.status]} dot>{CONTRACT_STATUS_LABEL[contract.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
