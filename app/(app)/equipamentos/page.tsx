import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Plus, Search, Wind } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { listEquipment } from "@/server/data/queries";
import { EQUIPMENT_STATUS_LABEL, EQUIPMENT_TYPE_LABEL } from "@/domain/contracts";
import { can } from "@/domain/permissions";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Equipamentos" };

const STATUS_TONE = { ativo: "success", manutencao: "warning", inativo: "neutral" } as const;

export default async function EquipmentPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; status?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const result = await listEquipment(user.tenantId, {
    q: params.q,
    type: params.type,
    status: params.status,
  });
  const canWrite = can(user.role, "equipment:write");
  const active = result.items.filter((item) => item.status === "ativo").length;
  const inMaintenance = result.items.filter((item) => item.status === "manutencao").length;
  const withContract = result.items.filter((item) => item.contractCode).length;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-title font-extrabold text-fg">Equipamentos</h1>
          <p className="mt-1 text-body text-fg-soft">
            Inventário de ar-condicionado por cliente e local, com histórico de atendimentos e contrato preventivo.
          </p>
        </div>
        {canWrite ? (
          <LinkButton href="/equipamentos/novo" size="sm" icon={<Plus className="size-4" aria-hidden="true" />}>
            Novo equipamento
          </LinkButton>
        ) : null}
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Ativos", value: active, hint: "em operação" },
          { label: "Em manutenção", value: inMaintenance, hint: "com ocorrência aberta" },
          { label: "Com contrato", value: withContract, hint: "cobertura preventiva" },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-4">
            <p className="text-caption text-fg-soft">{kpi.label}</p>
            <p className="mt-1 text-title font-extrabold text-fg tabular">{String(kpi.value).padStart(2, "0")}</p>
            <p className="text-caption text-fg-muted">{kpi.hint}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <form className="flex flex-wrap items-end gap-2" method="get">
          <label className="flex min-w-56 flex-1 flex-col gap-1">
            <span className="text-caption font-semibold text-fg-soft">Buscar</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
              <input
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Cliente, marca, modelo, série ou etiqueta"
                className="min-h-11 w-full rounded-field border border-control-border bg-surface py-2 pl-9 pr-3 text-body text-fg focus:border-accent focus:outline-2 focus:outline-accent"
              />
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-fg-soft">Tipo</span>
            <select name="type" defaultValue={params.type ?? "todos"} className="min-h-11 rounded-field border border-control-border bg-surface px-3 text-body text-fg">
              <option value="todos">Todos</option>
              {Object.entries(EQUIPMENT_TYPE_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-fg-soft">Status</span>
            <select name="status" defaultValue={params.status ?? "todos"} className="min-h-11 rounded-field border border-control-border bg-surface px-3 text-body text-fg">
              <option value="todos">Todos</option>
              {Object.entries(EQUIPMENT_STATUS_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-pill bg-primary px-4 text-body font-semibold text-on-primary">
            Filtrar
          </button>
        </form>
      </Card>

      {result.items.length === 0 ? (
        <Card className="p-8 text-center">
          <Wind className="mx-auto size-8 text-fg-muted" strokeWidth={1.6} aria-hidden="true" />
          <p className="mt-3 text-subtitle font-bold text-fg">Nenhum equipamento encontrado</p>
          <p className="mt-1 text-body text-fg-soft">Cadastre o primeiro split, cassete ou janela para começar.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-body">
              <caption className="sr-only">Equipamentos de climatização</caption>
              <thead>
                <tr className="border-b border-border text-caption text-fg-soft uppercase">
                  <th scope="col" className="px-4 py-3 font-semibold">Equipamento</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Cliente / local</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Ambiente</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Contrato</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Último serviço</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={item.id} className="border-b border-border last:border-0 hover:bg-surface-hover/60">
                    <td className="px-4 py-3">
                      <Link href={`/equipamentos/${item.id}`} className="font-semibold text-accent hover:underline">
                        {item.brand} {item.model}
                      </Link>
                      <p className="text-caption text-fg-muted">
                        {EQUIPMENT_TYPE_LABEL[item.type]} · {item.btu.toLocaleString("pt-BR")} BTUs{item.tag ? ` · ${item.tag}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-fg">{item.customerName}</p>
                      <p className="text-caption text-fg-muted">{item.siteLabel}</p>
                    </td>
                    <td className="px-3 py-3 text-fg-soft">{item.environment ?? "—"}</td>
                    <td className="px-3 py-3">
                      {item.contractCode ? <Badge tone="accent" dot={false}>{item.contractCode}</Badge> : <span className="text-fg-muted">—</span>}
                    </td>
                    <td className="px-3 py-3 text-fg-soft tabular">{item.lastServiceAt ? formatDate(item.lastServiceAt) : "—"}</td>
                    <td className="px-3 py-3">
                      <Badge tone={STATUS_TONE[item.status]} dot>{EQUIPMENT_STATUS_LABEL[item.status]}</Badge>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Link href={`/equipamentos/${item.id}`} className="inline-flex min-h-9 items-center gap-1 text-caption font-semibold text-accent hover:underline">
                        Abrir <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border md:hidden">
            {result.items.map((item) => (
              <li key={item.id}>
                <Link href={`/equipamentos/${item.id}`} className="flex items-start justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block font-semibold text-fg">{item.brand} {item.model}</span>
                    <span className="block truncate text-caption text-fg-soft">{item.customerName} · {item.siteLabel}</span>
                    <span className="block text-caption text-fg-muted">{EQUIPMENT_TYPE_LABEL[item.type]} · {item.btu.toLocaleString("pt-BR")} BTUs</span>
                  </span>
                  <Badge tone={STATUS_TONE[item.status]} dot>{EQUIPMENT_STATUS_LABEL[item.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
