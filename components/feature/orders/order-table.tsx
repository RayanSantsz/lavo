import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { WorkOrderListItem } from "@/server/data/queries";
import { StatusBadge } from "@/components/ui/badge";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { OrderQuickActions } from "@/components/feature/orders/order-actions";
import { workOrderNumberLabel } from "@/domain/quote";
import { formatBRL, formatDate, formatTime } from "@/lib/format";
import { cn } from "@/lib/cn";

export function OrderTable({ items, canTransition }: { items: WorkOrderListItem[]; canTransition: boolean }) {
  return (
    <div className="hidden w-full max-w-full min-w-0 overflow-hidden md:block">
      <TableWrap>
        <Table caption="Ordens de serviÃ§o">
          <THead>
            <TR>
              <TH>OS / cliente</TH>
              <TH>Itens</TH>
              <TH>Prazo</TH>
              <TH>Status</TH>
              <TH>ResponsÃ¡vel</TH>
              <TH align="right">Total</TH>
              <TH align="right">AÃ§Ãµes</TH>
            </TR>
          </THead>
          <TBody>
            {items.map((order) => (
              <TR key={order.id} interactive>
                <TD>
                  <Link href={`/ordens/${order.id}`} className="group block rounded-field">
                    <span className="font-semibold text-fg group-hover:text-accent">
                      {workOrderNumberLabel(order.number)}
                    </span>
                    <span className="mt-0.5 block max-w-56 truncate text-caption text-fg-soft">
                      {order.customerName}
                    </span>
                  </Link>
                </TD>
                <TD>
                  <span className="block max-w-52 truncate text-fg-soft">{order.piecesLabel}</span>
                  <span className="mt-1 flex items-center gap-2">
                    <span
                      className="h-1 w-20 overflow-hidden rounded-pill bg-surface-sunken"
                      role="img"
                      aria-label={`ProduÃ§Ã£o em ${order.progress}%`}
                    >
                      <span
                        className="block h-full rounded-pill bg-accent"
                        style={{ width: `${order.progress}%` }}
                      />
                    </span>
                    <span className="text-caption text-fg-muted tabular">{order.progress}%</span>
                  </span>
                </TD>
                <TD>
                  <span
                    className={cn("block tabular", order.displayStatus === "atrasada" ? "font-semibold text-danger" : "text-fg")}
                  >
                    {formatDate(order.deadline)}
                  </span>
                  {order.scheduledAt ? (
                    <span className="block text-caption text-fg-muted tabular">
                      Agenda {formatTime(order.scheduledAt)}
                    </span>
                  ) : null}
                </TD>
                <TD>
                  <StatusBadge status={order.displayStatus} />
                </TD>
                <TD>
                  <span className="block truncate text-fg-soft">{order.assigneeName ?? "NÃ£o atribuÃ­da"}</span>
                  <span className="block truncate text-caption text-fg-muted">
                    {order.district ?? "Sem endereÃ§o"}
                  </span>
                </TD>
                <TD align="right" className="font-semibold text-fg tabular">
                  {formatBRL(order.totalCents, { compact: true })}
                </TD>
                <TD align="right">
                  <div className="flex items-center justify-end gap-1">
                    <OrderQuickActions
                      orderId={order.id}
                      status={order.status}
                      canTransition={canTransition}
                      label={`AÃ§Ãµes da ${workOrderNumberLabel(order.number)}`}
                    />
                    <Link
                      href={`/ordens/${order.id}`}
                      aria-label={`Abrir ${workOrderNumberLabel(order.number)}`}
                      className="inline-flex size-11 items-center justify-center rounded-pill text-fg-muted transition-fast hover:bg-surface-hover hover:text-fg sm:size-9"
                    >
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableWrap>
    </div>
  );
}

export function OrderCards({ items, canTransition }: { items: WorkOrderListItem[]; canTransition: boolean }) {
  return (
    <ul className="flex flex-col gap-2 md:hidden">
      {items.map((order) => (
        <li key={order.id} className="card-surface p-4">
          <div className="flex items-start justify-between gap-2">
            <Link href={`/ordens/${order.id}`} className="min-w-0 flex-1 rounded-field">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-body font-semibold text-fg">{workOrderNumberLabel(order.number)}</span>
                <StatusBadge status={order.displayStatus} />
              </span>
              <span className="mt-1 block truncate text-body text-fg-soft">{order.customerName}</span>
              <span className="mt-0.5 block truncate text-caption text-fg-muted">{order.piecesLabel}</span>
            </Link>
            <OrderQuickActions
              orderId={order.id}
              status={order.status}
              canTransition={canTransition}
              label={`AÃ§Ãµes da ${workOrderNumberLabel(order.number)}`}
            />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2 border-t border-border pt-3">
            <div className="min-w-0 text-caption text-fg-soft">
              <p className={cn("tabular", order.displayStatus === "atrasada" && "font-semibold text-danger")}>
                Prazo {formatDate(order.deadline)}
              </p>
              <p className="truncate text-fg-muted">
                {order.assigneeName ?? "NÃ£o atribuÃ­da"} Â· {order.district ?? "Sem endereÃ§o"}
              </p>
            </div>
            <span className="shrink-0 text-body font-semibold text-fg tabular">
              {formatBRL(order.totalCents, { compact: true })}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
