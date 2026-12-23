import Link from "next/link";
import { Inbox } from "lucide-react";
import type { WorkOrderListItem } from "@/server/data/queries";
import { STATUS_CONFIG, type WorkOrderStatus } from "@/domain/work-order/status";
import { StatusBadge } from "@/components/ui/badge";
import { OrderQuickActions } from "@/components/feature/orders/order-actions";
import { workOrderNumberLabel } from "@/domain/quote";
import { formatBRL, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";

interface KanbanColumn {
  status: WorkOrderStatus;
  items: WorkOrderListItem[];
}

export function KanbanBoard({
  columns,
  canTransition,
}: {
  columns: KanbanColumn[];
  canTransition: boolean;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
      {columns.map((column) => {
        const config = STATUS_CONFIG[column.status];
        const totalCents = column.items.reduce((sum, order) => sum + order.totalCents, 0);
        const headingId = `kanban-${column.status}`;

        return (
          <section
            key={column.status}
            aria-labelledby={headingId}
            className="flex min-w-0 flex-col gap-2 rounded-card border border-border bg-surface-sunken/60 p-2.5"
          >
            <header className="flex items-start justify-between gap-2 px-1.5 pt-1">
              <div className="min-w-0">
                <h2 id={headingId} className="text-subtitle font-semibold text-fg">
                  {config.label}
                  <span className="ml-2 rounded-pill bg-surface px-2 py-0.5 text-caption font-semibold text-fg-soft tabular">
                    {column.items.length}
                  </span>
                </h2>
                <p className="mt-0.5 truncate text-caption text-fg-muted">
                  {column.items.length === 0
                    ? "Coluna vazia"
                    : `${formatBRL(totalCents, { compact: true })} em produção`}
                </p>
              </div>
            </header>

            {column.items.length === 0 ? (
              <p className="flex items-center gap-2 rounded-field border border-dashed border-border px-3 py-6 text-caption text-fg-muted">
                <Inbox className="size-3.5 shrink-0" aria-hidden="true" />
                Nenhuma OS nesta etapa.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {column.items.map((order) => (
                  <li key={order.id} className={cn("card-surface lv-vcard p-3", order.status === "pronta" && "is-ready")}>
                    <div className="flex items-start justify-between gap-1.5">
                      <Link href={`/ordens/${order.id}`} className="min-w-0 flex-1 rounded-field">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-body font-semibold text-fg">
                            {workOrderNumberLabel(order.number)}
                          </span>
                          {order.displayStatus === "atrasada" ? <StatusBadge status="atrasada" /> : null}
                        </span>
                        <span className="mt-1 block truncate text-body text-fg-soft">{order.customerName}</span>
                        <span className="mt-0.5 block truncate text-caption text-fg-muted">{order.piecesLabel}</span>
                      </Link>
                      <OrderQuickActions
                        orderId={order.id}
                        status={order.status}
                        canTransition={canTransition}
                        label={`Ações da ${workOrderNumberLabel(order.number)}`}
                      />
                    </div>

                    <div className="mt-2.5 flex items-end justify-between gap-2 border-t border-border pt-2.5">
                      <span className="min-w-0 text-caption text-fg-soft">
                        <span
                          className={cn(
                            "block tabular",
                            order.displayStatus === "atrasada" ? "font-semibold text-danger" : "text-fg-soft",
                          )}
                        >
                          {order.displayStatus === "atrasada" ? "Atrasada · " : ""}Prazo {formatDate(order.deadline)}
                        </span>
                        <span className="block truncate text-fg-muted">
                          {order.assigneeName ?? "Não atribuída"}
                        </span>
                      </span>
                      <span className="shrink-0 text-caption font-semibold text-fg tabular">
                        {formatBRL(order.totalCents, { compact: true })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
