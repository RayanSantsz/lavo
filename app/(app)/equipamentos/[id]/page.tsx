import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarDays, FileCheck2, MapPin, Plus, Wind, Wrench } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getEquipmentDetail } from "@/server/data/queries";
import { CONTRACT_STATUS_LABEL, EQUIPMENT_STATUS_LABEL, EQUIPMENT_TYPE_LABEL, FREQUENCY_LABEL } from "@/domain/contracts";
import { workOrderNumberLabel } from "@/domain/quote";
import { StatusBadge } from "@/components/ui/badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import { EquipmentActions } from "@/components/feature/equipment/equipment-actions";
import { formatBRL, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Equipamento" };

const STATUS_TONE = { ativo: "success", manutencao: "warning", inativo: "neutral" } as const;
const CONTRACT_TONE = { ativa: "success", suspensa: "warning", encerrada: "neutral" } as const;

export default async function EquipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const detail = await getEquipmentDetail(user.tenantId, id);
  if (!detail) notFound();

  const { equipment, customer, site, contracts, orders } = detail;
  const canWrite = can(user.role, "equipment:write");
  const canDelete = can(user.role, "equipment:delete");
  const activeContract = contracts.find((contract) => contract.status === "ativa");
  const lastOrder = orders[0];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <Link
            href="/equipamentos"
            aria-label="Voltar para equipamentos"
            className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-field border border-border bg-surface text-fg-soft transition-fast hover:bg-surface-hover hover:text-fg"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-title font-extrabold text-fg">
              {equipment.brand} {equipment.model}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone="accent" dot={false}>
                <Wind className="size-3" aria-hidden="true" />
                {EQUIPMENT_TYPE_LABEL[equipment.type]}
              </Badge>
              <Badge tone={STATUS_TONE[equipment.status]} dot>
                {EQUIPMENT_STATUS_LABEL[equipment.status]}
              </Badge>
              {equipment.tag ? <Badge tone="neutral" dot={false}>{equipment.tag}</Badge> : null}
            </div>
          </div>
          {canWrite ? (
            <div className="hidden shrink-0 sm:block">
              <EquipmentActions equipmentId={equipment.id} label={`${equipment.brand} ${equipment.model}`} canDelete={canDelete} />
            </div>
          ) : null}
        </div>
        {canWrite ? (
          <div className="sm:hidden">
            <EquipmentActions equipmentId={equipment.id} label={`${equipment.brand} ${equipment.model}`} canDelete={canDelete} />
          </div>
        ) : null}
      </header>

      <section className="card-surface grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 xl:grid-cols-6">
        <div>
          <p className="text-caption text-fg-muted">Cliente</p>
          <Link href={`/clientes/${customer.id}`} className="mt-0.5 block truncate text-body font-semibold text-fg hover:text-accent">
            {customer.name}
          </Link>
        </div>
        <div>
          <p className="flex items-center gap-1 text-caption text-fg-muted"><MapPin className="size-3.5" aria-hidden="true" /> Local</p>
          <p className="mt-0.5 truncate text-body font-semibold text-fg">{site?.label ?? "—"}</p>
        </div>
        <div>
          <p className="text-caption text-fg-muted">Capacidade</p>
          <p className="mt-0.5 text-body font-semibold text-fg tabular">{equipment.btu.toLocaleString("pt-BR")} BTUs</p>
        </div>
        <div>
          <p className="text-caption text-fg-muted">Série</p>
          <p className="mt-0.5 truncate text-body font-semibold text-fg">{equipment.serial ?? "—"}</p>
        </div>
        <div>
          <p className="text-caption text-fg-muted">Instalação</p>
          <p className="mt-0.5 text-body font-semibold text-fg tabular">{equipment.installedAt ? formatDate(equipment.installedAt) : "—"}</p>
        </div>
        <div>
          <p className="text-caption text-fg-muted">Garantia</p>
          <p className="mt-0.5 text-body font-semibold text-fg tabular">{equipment.warrantyUntil ? formatDate(equipment.warrantyUntil) : "—"}</p>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <div className="flex flex-col gap-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
                <Wrench className="size-4 text-fg-soft" aria-hidden="true" />
                Histórico de atendimentos
              </h2>
              <LinkButton
                href={`/ordens/nova?cliente=${customer.id}&equipamento=${equipment.id}`}
                variant="secondary"
                size="sm"
                icon={<Plus className="size-4" aria-hidden="true" />}
              >
                Nova OS
              </LinkButton>
            </div>

            {orders.length === 0 ? (
              <p className="mt-3 rounded-field border border-dashed border-border px-3 py-6 text-caption text-fg-muted">
                Nenhuma ordem de serviço vinculada a este equipamento.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {orders.map((order) => (
                  <li key={order.id}>
                    <Link href={`/ordens/${order.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span className="min-w-0">
                        <span className="block font-semibold text-fg">
                          {workOrderNumberLabel(order.number)} · {order.piecesLabel}
                        </span>
                        <span className="block text-caption text-fg-soft">
                          {formatDate(order.scheduledAt ?? order.createdAt)} · {formatBRL(order.totalCents)}
                        </span>
                      </span>
                      <StatusBadge status={order.displayStatus} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
              <FileCheck2 className="size-4 text-fg-soft" aria-hidden="true" />
              Contratos preventivos
            </h2>
            {contracts.length === 0 ? (
              <p className="mt-3 rounded-field border border-dashed border-border px-3 py-6 text-caption text-fg-muted">
                Este equipamento ainda não faz parte de um contrato preventivo.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {contracts.map((contract) => (
                  <li key={contract.id}>
                    <Link href={`/contratos/${contract.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span>
                        <span className="block font-semibold text-fg">{contract.code}</span>
                        <span className="block text-caption text-fg-soft">
                          {FREQUENCY_LABEL[contract.frequency]} · próxima visita {contract.nextVisitAt ? formatDate(contract.nextVisitAt) : "a definir"}
                        </span>
                      </span>
                      <Badge tone={CONTRACT_TONE[contract.status]} dot>{CONTRACT_STATUS_LABEL[contract.status]}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-4">
            <h2 className="text-heading font-bold text-fg">Ficha técnica</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-body">
              <div><dt className="text-caption text-fg-muted">Tipo</dt><dd className="font-semibold text-fg">{EQUIPMENT_TYPE_LABEL[equipment.type]}</dd></div>
              <div><dt className="text-caption text-fg-muted">Tensão</dt><dd className="font-semibold text-fg">{equipment.voltage ?? "—"}</dd></div>
              <div><dt className="text-caption text-fg-muted">Ambiente</dt><dd className="font-semibold text-fg">{equipment.environment ?? "—"}</dd></div>
              <div><dt className="text-caption text-fg-muted">Unidade interna</dt><dd className="font-semibold text-fg">{equipment.indoorUnit ?? "—"}</dd></div>
              <div><dt className="text-caption text-fg-muted">Unidade externa</dt><dd className="font-semibold text-fg">{equipment.outdoorUnit ?? "—"}</dd></div>
              <div><dt className="text-caption text-fg-muted">Etiqueta</dt><dd className="font-semibold text-fg">{equipment.tag ?? "—"}</dd></div>
            </dl>
            {equipment.notes ? (
              <div className="mt-3 border-t border-border pt-3">
                <p className="text-caption font-semibold text-fg-soft">Observações</p>
                <p className="mt-1 whitespace-pre-line text-body text-fg-soft">{equipment.notes}</p>
              </div>
            ) : null}
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-heading font-bold text-fg">
              <CalendarDays className="size-4 text-fg-soft" aria-hidden="true" />
              Próxima preventiva
            </h2>
            {activeContract?.nextVisitAt ? (
              <>
                <p className="mt-2 text-title font-extrabold text-fg tabular">{formatDate(activeContract.nextVisitAt)}</p>
                <p className="text-caption text-fg-soft">Contrato {activeContract.code} · {FREQUENCY_LABEL[activeContract.frequency]}</p>
                <Link href={`/contratos/${activeContract.id}`} className="mt-2 inline-flex min-h-9 items-center gap-1 text-caption font-semibold text-accent hover:underline">
                  Ver contrato <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <p className="mt-2 text-body text-fg-soft">Sem contrato ativo. Crie um contrato preventivo para acompanhar as visitas.</p>
            )}
          </Card>

          {lastOrder ? (
            <Card className="p-4">
              <h2 className="text-heading font-bold text-fg">Último atendimento</h2>
              <Link href={`/ordens/${lastOrder.id}`} className="mt-2 flex min-h-11 items-center justify-between gap-2 rounded-field border border-border px-3 hover:bg-surface-hover">
                <span className="font-semibold text-fg">{workOrderNumberLabel(lastOrder.number)}</span>
                <span className="text-caption text-fg-soft tabular">{formatBRL(lastOrder.totalCents)}</span>
              </Link>
              <p className="mt-2 text-caption text-fg-muted">{formatDate(lastOrder.scheduledAt ?? lastOrder.createdAt)}</p>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
