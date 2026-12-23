import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Plus, Sparkles } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getBilling, listQuotes, type QuoteListItem } from "@/server/data/queries";
import { can, orderReadScope } from "@/domain/permissions";
import { QUOTE_STATUS_CONFIG, quoteNumberLabel } from "@/domain/quote";
import type { QuoteStatus } from "@/domain/entities";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/link-button";
import { QuoteStatusBadge } from "@/components/ui/badge";
import { SearchForm } from "@/components/ui/search-form";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatBRL, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Orçamentos" };

const STATUS_ORDER: QuoteStatus[] = ["rascunho", "enviado", "aprovado", "recusado", "expirado"];

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function isQuoteStatus(value: string | undefined): value is QuoteStatus {
  return Boolean(value) && STATUS_ORDER.includes(value as QuoteStatus);
}

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; status?: string | string[]; pagina?: string | string[] }>;
}) {
  const user = await requireUser();
  const raw = await searchParams;

  const q = firstValue(raw.q)?.trim() ?? "";
  const statusParam = firstValue(raw.status);
  const statusFilter = isQuoteStatus(statusParam) ? statusParam : undefined;
  const requestedPage = Number.parseInt(firstValue(raw.pagina) ?? "1", 10);

  let quotes: Awaited<ReturnType<typeof listQuotes>> | null = null;
  try {
    quotes = await listQuotes(
      user.tenantId,
      {
        q,
        status: statusFilter,
        page: Number.isFinite(requestedPage) ? requestedPage : 1,
      },
      orderReadScope(user.role, user.id),
    );
  } catch {
    quotes = null;
  }

  const canBilling = can(user.role, "billing:read");
  const billing = canBilling ? await getBilling(user.tenantId).catch(() => null) : null;
  const canWrite = can(user.role, "quotes:write");
  const hasFilters = Boolean(q) || Boolean(statusFilter);
  const usagePercent = billing?.usage.workOrdersPercent ?? 0;
  const usageFull = billing ? billing.usage.workOrders >= billing.plan.limits.workOrdersPerMonth : false;

  function filterHref(status?: QuoteStatus) {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (status) search.set("status", status);
    const query = search.toString();
    return query ? `/orcamentos?${query}` : "/orcamentos";
  }

  const header = (
    <PageHeader
      title="Orçamentos"
      description={
        quotes && quotes.total > 0
          ? `${quotes.total} ${quotes.total === 1 ? "orçamento" : "orçamentos"}${
              statusFilter ? ` com status ${QUOTE_STATUS_CONFIG[statusFilter].label.toLowerCase()}` : ""
            }${q ? ` para “${q}”` : ""}.`
          : "Propostas enviadas para clientes, com validade e link de aprovação."
      }
      actions={
        canWrite ? (
          <LinkButton href="/orcamentos/novo" icon={<Plus className="size-4" aria-hidden="true" />}>
            Novo orçamento
          </LinkButton>
        ) : null
      }
    />
  );

  if (!quotes) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <ErrorState
          title="Não foi possível carregar os orçamentos"
          description="A consulta falhou. Nada foi perdido — tente carregar a lista novamente."
          action={<LinkButton href="/orcamentos" variant="secondary">Tentar novamente</LinkButton>}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}

      {billing && usagePercent >= 80 ? (
        <div
          role="status"
          className={cn(
            "flex flex-wrap items-start gap-3 rounded-card border px-4 py-3",
            usageFull ? "border-warning/40 bg-tone-warning" : "border-border bg-surface",
          )}
        >
          <Sparkles
            className={cn("mt-0.5 size-4 shrink-0", usageFull ? "text-warning" : "text-fg-muted")}
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className={cn("text-body font-semibold", usageFull ? "text-warning" : "text-fg")}>
              {usageFull
                ? "Limite de OS do mês atingido"
                : `Você usou ${usagePercent}% do limite de OS do mês`}
            </p>
            <p className="text-caption text-fg-soft">
              {billing.usage.workOrders} de {billing.plan.limits.workOrdersPerMonth} OS no plano {billing.plan.name}.
              Converter um orçamento em OS consome esse limite.
            </p>
          </div>
          <LinkButton href="/assinatura" variant="secondary" size="sm">
            Ver planos
          </LinkButton>
        </div>
      ) : null}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <SearchForm
          basePath="/orcamentos"
          defaultValue={q}
          placeholder="Buscar por cliente, número ou telefone"
          label="Buscar orçamentos"
          params={statusFilter ? { status: statusFilter } : {}}
        />
        <nav aria-label="Filtrar orçamentos por status" className="flex flex-wrap items-center gap-1.5">
          <Link
            href={filterHref()}
            aria-current={!statusFilter ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-pill border px-3 text-body font-semibold transition-fast sm:min-h-9",
              !statusFilter
                ? "border-border-strong bg-surface text-fg shadow-e1"
                : "border-transparent text-fg-soft hover:bg-surface-hover hover:text-fg",
            )}
          >
            Todos
          </Link>
          {STATUS_ORDER.map((status) => {
            const active = statusFilter === status;
            return (
              <Link
                key={status}
                href={filterHref(status)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-pill border px-3 text-body font-semibold transition-fast sm:min-h-9",
                  active
                    ? "border-border-strong bg-surface text-fg shadow-e1"
                    : "border-transparent text-fg-soft hover:bg-surface-hover hover:text-fg",
                )}
              >
                {QUOTE_STATUS_CONFIG[status].label}
              </Link>
            );
          })}
        </nav>
      </div>

      {quotes.total === 0 ? (
        hasFilters ? (
          <EmptyState
            icon={FileText}
            title="Nenhum orçamento encontrado"
            description={
              q
                ? `Não encontramos orçamentos para “${q}”${
                    statusFilter ? ` com status ${QUOTE_STATUS_CONFIG[statusFilter].label.toLowerCase()}` : ""
                  }. Ajuste a busca ou limpe os filtros.`
                : statusFilter
                  ? `Não há orçamentos com status ${QUOTE_STATUS_CONFIG[statusFilter].label.toLowerCase()}.`
                  : "Ajuste os filtros para ver outros orçamentos."
            }
            action={
              <LinkButton href="/orcamentos" variant="secondary">
                Limpar filtros
              </LinkButton>
            }
          />
        ) : (
          <EmptyState
            icon={FileText}
            title="Nenhum orçamento ainda"
            description="Monte a proposta com os itens e valores, envie o link para o cliente aprovar e converta em OS com um clique."
            action={
              canWrite ? (
                <LinkButton href="/orcamentos/novo" icon={<Plus className="size-4" aria-hidden="true" />}>
                  Novo orçamento
                </LinkButton>
              ) : (
                <LinkButton href="/clientes" variant="secondary">
                  Ver clientes
                </LinkButton>
              )
            }
          />
        )
      ) : (
        <>
          <TableWrap className="hidden md:block">
            <Table caption="Orçamentos">
              <THead>
                <TR>
                  <TH>Orçamento</TH>
                  <TH>Cliente</TH>
                  <TH>Status</TH>
                  <TH>Validade</TH>
                  <TH align="right">Total</TH>
                </TR>
              </THead>
              <TBody>
                {quotes.items.map((row) => (
                  <QuoteTableRow key={row.id} row={row} />
                ))}
              </TBody>
            </Table>
          </TableWrap>

          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-card border border-border bg-surface md:hidden">
            {quotes.items.map((row) => (
              <li key={row.id}>
                <Link href={`/orcamentos/${row.id}`} className="flex items-start justify-between gap-3 p-4">
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold text-fg">{row.customerName}</span>
                    <span className="block text-caption text-fg-soft">
                      {quoteNumberLabel(row.number)} · {row.itemsCount} {row.itemsCount === 1 ? "item" : "itens"}
                    </span>
                    <span className="mt-1 block text-caption text-fg-muted">
                      Válido até {formatDate(row.validUntil)}
                      {row.workOrderId ? " · OS aberta" : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1.5">
                    <QuoteStatusBadge status={row.status} />
                    <span className="text-body font-semibold text-fg tabular">{formatBRL(row.totalCents)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <Pagination
            page={quotes.page}
            pageCount={quotes.pageCount}
            total={quotes.total}
            basePath="/orcamentos"
            params={{ q: q || undefined, status: statusFilter }}
          />
        </>
      )}
    </div>
  );
}

function QuoteTableRow({ row }: { row: QuoteListItem }) {
  return (
    <TR interactive>
      <TD>
        <Link href={`/orcamentos/${row.id}`} className="block">
          <span className="font-semibold text-fg">{quoteNumberLabel(row.number)}</span>
          <span className="block text-caption text-fg-soft">
            {row.itemsCount} {row.itemsCount === 1 ? "item" : "itens"}
          </span>
        </Link>
      </TD>
      <TD>
        <span className="block truncate text-body text-fg">{row.customerName}</span>
      </TD>
      <TD>
        <span className="flex flex-col items-start gap-1">
          <QuoteStatusBadge status={row.status} />
          {row.workOrderId ? (
            <Link href={`/ordens/${row.workOrderId}`} className="text-caption font-semibold text-accent hover:underline">
              Ver OS
            </Link>
          ) : null}
        </span>
      </TD>
      <TD className="tabular">{formatDate(row.validUntil)}</TD>
      <TD align="right" className="font-semibold text-fg tabular">
        {formatBRL(row.totalCents)}
      </TD>
    </TR>
  );
}
