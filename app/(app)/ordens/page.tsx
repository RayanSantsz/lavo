import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Columns3, List, Plus } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { can } from "@/domain/permissions";
import { listWorkOrders, listWorkOrdersForBoard } from "@/server/data/queries";
import { STATUS_CONFIG, type WorkOrderStatus } from "@/domain/work-order/status";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/link-button";
import { SearchForm } from "@/components/ui/search-form";
import { EmptyState } from "@/components/ui/states";
import { Pagination } from "@/components/ui/pagination";
import { OrderTable, OrderCards } from "@/components/feature/orders/order-table";
import { KanbanBoard } from "@/components/feature/orders/kanban-board";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Ordens de serviço" };

interface OrdersPageProps {
  searchParams: Promise<{ q?: string; status?: string; visao?: string; pagina?: string }>;
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: "todos", label: "Todas" },
  { value: "orcada", label: STATUS_CONFIG.orcada.label },
  { value: "aprovada", label: STATUS_CONFIG.aprovada.label },
  { value: "em_lavagem", label: STATUS_CONFIG.em_lavagem.label },
  { value: "em_reforma", label: STATUS_CONFIG.em_reforma.label },
  { value: "em_manutencao", label: STATUS_CONFIG.em_manutencao.label },
  { value: "pronta", label: STATUS_CONFIG.pronta.label },
  { value: "atrasada", label: STATUS_CONFIG.atrasada.label },
  { value: "entregue", label: STATUS_CONFIG.entregue.label },
  { value: "cancelada", label: STATUS_CONFIG.cancelada.label },
];

const COLUMN_STATUSES: WorkOrderStatus[] = ["aprovada", "em_lavagem", "em_reforma", "em_manutencao", "pronta"];

export default async function OrdersPage({ searchParams }: OrdersPageProps) {
  const user = await requireUser();
  const params = await searchParams;
  const canReadAll = can(user.role, "orders:read");
  const canWrite = can(user.role, "orders:write");
  const canTransition = can(user.role, "orders:transition");

  const q = params.q?.trim() ?? "";
  const status = params.status && params.status !== "todos" ? params.status : undefined;
  const requestedView = params.visao === "kanban" ? "kanban" : "lista";
  // Técnico enxerga apenas as próprias OS — o quadro não segmenta por responsável nesta fase.
  const view = canReadAll ? requestedView : "lista";
  const page = Number.parseInt(params.pagina ?? "1", 10);

  const assigneeId = canReadAll ? undefined : user.id;

  const listData =
    view === "lista"
      ? await listWorkOrders(user.tenantId, {
          q: q || undefined,
          status,
          page: Number.isFinite(page) ? page : 1,
          assigneeId,
        })
      : null;

  const board = view === "kanban" ? await listWorkOrdersForBoard(user.tenantId, { q: q || undefined, assigneeId }) : null;
  const columns = board
    ? COLUMN_STATUSES.map((columnStatus) => ({
        status: columnStatus,
        items: board.find((column) => column.status === columnStatus)?.items ?? [],
      }))
    : [];
  const boardTotal = columns.reduce((sum, column) => sum + column.items.length, 0);

  const isFiltered = Boolean(q) || Boolean(status);

  function href(next: { view?: "lista" | "kanban"; status?: string; page?: number }) {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    const nextStatus = next.status === undefined ? status : next.status;
    if (nextStatus && nextStatus !== "todos") search.set("status", nextStatus);
    if (next.view === "kanban") search.set("visao", "kanban");
    if (next.page && next.page > 1) search.set("pagina", String(next.page));
    const query = search.toString();
    return query ? `/ordens?${query}` : "/ordens";
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Produção"
        title="Ordens de serviço"
        description="Acompanhe peças e equipamentos da abertura à entrega. O status de atraso é calculado pelo prazo, sem ajuste manual."
        actions={
          <>
            {canReadAll ? (
              <LinkButton
                href="/orcamentos"
                variant="secondary"
                icon={<ClipboardCheck className="size-4" aria-hidden="true" />}
              >
                Orçamentos
              </LinkButton>
            ) : null}
            {canWrite ? (
              <LinkButton href="/ordens/nova" icon={<Plus className="size-4" aria-hidden="true" />}>
                Nova OS
              </LinkButton>
            ) : null}
          </>
        }
      />

      <section className="flex flex-col gap-3" aria-label="Busca, filtros e visão">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchForm
            basePath="/ordens"
            defaultValue={q}
            placeholder="Número, cliente, peça ou telefone"
            label="Buscar ordens de serviço"
            params={{ status, visao: view === "kanban" ? "kanban" : undefined }}
          />
          {canReadAll ? (
            <nav aria-label="Alternar visão" className="inline-flex shrink-0 rounded-pill border border-border bg-surface-sunken p-1">
              {[
                { value: "lista" as const, label: "Lista", icon: List },
                { value: "kanban" as const, label: "Quadro", icon: Columns3 },
              ].map((option) => {
                const active = view === option.value;
                return (
                  <Link
                    key={option.value}
                    href={href({ view: option.value })}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-pill px-3 text-body font-semibold transition-fast",
                      active ? "bg-surface text-fg shadow-e1" : "text-fg-soft hover:text-fg",
                    )}
                  >
                    <option.icon className="size-4" aria-hidden="true" />
                    {option.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>

        {view === "lista" ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por status">
            {STATUS_FILTERS.map((filter) => {
              const active = status === filter.value || (!status && filter.value === "todos");
              return (
                <Link
                  key={filter.value}
                  href={href({ status: filter.value })}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-pill border px-3.5 text-caption font-semibold transition-fast sm:min-h-9",
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-control-border bg-surface text-fg-soft hover:bg-surface-hover hover:text-fg",
                  )}
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>
        ) : null}

        <p className="text-caption text-fg-muted tabular" aria-live="polite">
          {view === "lista"
            ? `${listData?.total ?? 0} ${(listData?.total ?? 0) === 1 ? "ordem" : "ordens"}${isFiltered ? " com os filtros atuais" : ""}.`
            : `${boardTotal} ${boardTotal === 1 ? "ordem" : "ordens"} no quadro${q ? " para a busca atual" : ""} · colunas Aprovada, Lavagem, Reforma, Manutenção e Pronta.`}
        </p>
      </section>

      {view === "lista" ? (
        (listData?.total ?? 0) === 0 ? (
          isFiltered ? (
            <EmptyState
              icon={ClipboardCheck}
              title="Nenhuma OS encontrada"
              description="Ajuste a busca ou o status. Ordens entregues e canceladas continuam no histórico."
              action={
                <LinkButton href="/ordens" variant="secondary">
                  Limpar filtros
                </LinkButton>
              }
            />
          ) : (
            <EmptyState
              icon={ClipboardCheck}
              title="Nenhuma ordem ainda"
              description="Crie a primeira OS para acompanhar produção, prazos e entrega."
              action={
                canWrite ? (
                  <LinkButton href="/ordens/nova" icon={<Plus className="size-4" aria-hidden="true" />}>
                    Nova OS
                  </LinkButton>
                ) : undefined
              }
            />
          )
        ) : (
          <>
            <OrderTable items={listData?.items ?? []} canTransition={canTransition} />
            <OrderCards items={listData?.items ?? []} canTransition={canTransition} />
            {listData ? (
              <Pagination
                page={listData.page}
                pageCount={listData.pageCount}
                total={listData.total}
                basePath="/ordens"
                params={{ q: q || undefined, status }}
                perPage={24}
              />
            ) : null}
          </>
        )
      ) : boardTotal === 0 && q ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Nenhuma OS no quadro"
          description="Nada encontrado para esta busca entre as ordens em produção."
          action={
            <LinkButton href="/ordens" variant="secondary">
              Limpar busca
            </LinkButton>
          }
        />
      ) : (
        <KanbanBoard columns={columns} canTransition={canTransition} />
      )}
    </div>
  );
}
