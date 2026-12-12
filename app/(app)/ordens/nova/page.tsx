import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { getCatalog, getAllSites, getCustomerOptions, getEquipmentOptions, getQuoteDetail, getTenant } from "@/server/data/queries";
import type { ServiceLine } from "@/domain/entities";
import { QUOTE_STATUS_CONFIG, effectiveQuoteStatus, quoteNumberLabel } from "@/domain/quote";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge, QuoteStatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/link-button";
import { NewOrderForm } from "@/components/feature/orders/new-order-form";
import { ConvertQuoteButton } from "@/components/feature/orders/quote-convert";
import { addDays, dateKey, formatBRL, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Nova OS" };

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; orcamento?: string; equipamento?: string; linha?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  if (!can(user.role, "orders:write")) {
    return (
      <EmptyState
        title="Sem permissão para criar OS"
        description="Seu perfil acompanha a produção, mas não abre ordens. Fale com o responsável pela operação."
        action={
          <LinkButton href="/ordens" variant="secondary">
            Voltar para ordens
          </LinkButton>
        }
      />
    );
  }

  const [customers, catalog, quoteDetail, sites, equipmentOptions, tenant] = await Promise.all([
    getCustomerOptions(user.tenantId),
    getCatalog(user.tenantId),
    params.orcamento ? getQuoteDetail(user.tenantId, params.orcamento) : Promise.resolve(null),
    getAllSites(user.tenantId),
    getEquipmentOptions(user.tenantId),
    getTenant(user.tenantId),
  ]);

  const quoteStatus = quoteDetail ? effectiveQuoteStatus(quoteDetail.quote) : null;
  const defaultCustomerId = params.cliente ?? quoteDetail?.customer.id;
  const defaultDeadline = dateKey(addDays(new Date(), 7));
  const enabledLines: ServiceLine[] =
    tenant?.segments && tenant.segments.length > 0 ? tenant.segments : ["estofados"];
  const selectedEquipment = equipmentOptions.find((item) => item.id === params.equipamento);
  const defaultLine: ServiceLine =
    params.linha === "climatizacao" || selectedEquipment
      ? "climatizacao"
      : quoteDetail?.quote.line ?? "estofados";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumb={[{ label: "Ordens", href: "/ordens" }, { label: "Nova OS" }]}
        title="Nova ordem de serviço"
        description="Registre peças ou equipamentos, serviços e prazo. O endereço é copiado do local de atendimento do cliente."
      />

      {params.orcamento && !quoteDetail ? (
        <div className="rounded-card border border-warning/40 bg-tone-warning px-4 py-3 text-body text-warning" role="alert">
          O orçamento informado não foi encontrado neste estúdio. Preencha a OS manualmente ou{" "}
          <Link href="/orcamentos" className="font-semibold underline underline-offset-2">
            volte para orçamentos
          </Link>
          .
        </div>
      ) : null}

      {quoteDetail && quoteStatus ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-accent-soft text-accent">
                <FileText className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="label-eyebrow">Orçamento de origem</p>
                <h2 className="text-subtitle font-semibold text-fg">
                  {quoteNumberLabel(quoteDetail.quote.number)} · {quoteDetail.customer.name}
                </h2>
                <p className="mt-0.5 text-caption text-fg-soft tabular">
                  {formatBRL(quoteDetail.quote.totalCents)} · validade {formatDate(quoteDetail.quote.validUntil)} ·{" "}
                  {quoteDetail.quote.items.length} {quoteDetail.quote.items.length === 1 ? "item" : "itens"}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <QuoteStatusBadge status={quoteStatus} />
                  {quoteDetail.workOrderId ? (
                    <Badge tone="success">Já convertido</Badge>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <LinkButton
                href={`/orcamentos/${quoteDetail.quote.id}`}
                variant="secondary"
                size="sm"
                icon={<ArrowRight className="size-4" aria-hidden="true" />}
              >
                Abrir orçamento
              </LinkButton>
              {quoteDetail.workOrderId ? (
                <LinkButton href={`/ordens/${quoteDetail.workOrderId}`} size="sm">
                  Ver OS existente
                </LinkButton>
              ) : quoteStatus === "aprovado" ? (
                <ConvertQuoteButton quoteId={quoteDetail.quote.id} />
              ) : null}
            </div>
          </div>

          {quoteDetail.workOrderId ? (
            <p className="mt-4 rounded-field border border-border bg-surface-sunken px-3 py-2 text-caption text-fg-soft">
              Este orçamento já gerou uma ordem de serviço. Edite a OS existente em vez de criar outra.
            </p>
          ) : quoteStatus === "aprovado" ? (
            <p className="mt-4 rounded-field border border-success/30 bg-tone-success px-3 py-2 text-caption text-success">
              Orçamento aprovado: converter mantém itens, quantidades e valores. O formulário abaixo é para casos em que a
              OS precisa ser diferente do orçamento.
            </p>
          ) : (
            <p className="mt-4 rounded-field border border-warning/40 bg-tone-warning px-3 py-2 text-caption text-warning">
              Status atual: {QUOTE_STATUS_CONFIG[quoteStatus].label}. Só é possível converter orçamentos aprovados; você
              ainda pode criar a OS manualmente.
            </p>
          )}
        </Card>
      ) : null}

      <NewOrderForm
        customers={customers}
        catalog={catalog.map((entry) => ({
          name: entry.name,
          category: entry.category,
          basePriceCents: entry.basePriceCents,
        }))}
        sites={sites.map((site) => ({ id: site.id, customerId: site.customerId, label: site.label, address: site.address }))}
        equipmentOptions={equipmentOptions.map((item) => ({
          id: item.id,
          customerId: item.customerId,
          siteId: item.siteId,
          label: item.label,
        }))}
        enabledLines={enabledLines}
        defaultCustomerId={selectedEquipment?.customerId ?? defaultCustomerId}
        defaultDeadline={defaultDeadline}
        defaultLine={defaultLine}
        defaultEquipmentId={selectedEquipment?.id}
      />
    </div>
  );
}
