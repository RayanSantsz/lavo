import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Boxes, Package, TrendingDown, Warehouse } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getStock } from "@/server/data/queries";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StockMovementDialog } from "@/components/feature/stock/stock-movement-dialog";
import { formatBRL, formatDate, formatTime } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Estoque" };

export default async function StockPage() {
  const user = await requireUser();
  const stock = await getStock(user.tenantId);
  const low = stock.items.filter((item) => item.balance <= item.minimum);

  return (
    <div className="flex flex-col gap-5 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Operação</p>
          <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">Estoque e materiais</h1>
          <p className="mt-1 text-body text-fg-soft">Saldos, mínimos e consumo por ordem de serviço.</p>
        </div>
        <StockMovementDialog items={stock.items} />
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Valor em estoque", value: formatBRL(stock.totalValueCents, { compact: true }), icon: Warehouse },
          { label: "Itens cadastrados", value: String(stock.items.length), icon: Package },
          { label: "Abaixo do mínimo", value: String(stock.lowStockCount), icon: AlertTriangle },
          { label: "Movimentações", value: String(stock.movements.length), icon: Boxes },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-field bg-surface-sunken text-accent">
                <kpi.icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div>
                <p className="text-body text-fg-soft">{kpi.label}</p>
                <p className="mt-0.5 text-display leading-tight tabular">{kpi.value}</p>
              </div>
            </div>
          </Card>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <div className="p-5 pb-3 sm:p-6 sm:pb-3">
            <CardHeader icon={Package} title="Produtos" description="Saldo atual, mínimo e custo unitário" />
          </div>
          <TableWrap className="rounded-none border-x-0 border-b-0">
            <Table caption="Produtos em estoque">
              <THead>
                <TR>
                  <TH>Produto</TH>
                  <TH>Unidade</TH>
                  <TH align="right">Saldo</TH>
                  <TH align="right">Mínimo</TH>
                  <TH align="right">Custo</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {stock.items.map((item) => {
                  const isLow = item.balance <= item.minimum;
                  return (
                    <TR key={item.id} interactive>
                      <TD className="font-medium text-fg">{item.name}</TD>
                      <TD>{item.unit}</TD>
                      <TD align="right" className={cn("font-semibold tabular", isLow ? "text-danger" : "text-fg")}>
                        {item.balance.toLocaleString("pt-BR")}
                      </TD>
                      <TD align="right" className="tabular">
                        {item.minimum}
                      </TD>
                      <TD align="right" className="tabular">
                        {formatBRL(item.costCents)}
                      </TD>
                      <TD>
                        <Badge tone={isLow ? "danger" : "success"}>{isLow ? "Repor" : "OK"}</Badge>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </TableWrap>
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="p-5 sm:p-6">
            <CardHeader icon={AlertTriangle} title="Alerta de reposição" description={`${low.length} itens no limite`} />
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {low.length === 0 ? (
                <li className="py-3 text-body text-fg-soft">Todos os itens acima do mínimo.</li>
              ) : (
                low.slice(0, 5).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 truncate text-body text-fg">{item.name}</span>
                    <span className="shrink-0 text-caption font-semibold text-danger tabular">
                      {item.balance}/{item.minimum} {item.unit}
                    </span>
                  </li>
                ))
              )}
            </ul>
            <Link href="/financeiro" className="mt-3 inline-flex items-center gap-1 text-caption font-semibold text-accent hover:underline">
              Ver impacto financeiro
            </Link>
          </Card>

          <Card className="p-5 sm:p-6">
            <CardHeader icon={TrendingDown} title="Movimentações recentes" />
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {stock.movements.slice(0, 8).map((movement) => (
                <li key={movement.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-body font-medium text-fg">{movement.itemName}</p>
                    <p className="truncate text-caption text-fg-muted">
                      {formatDate(movement.createdAt)} · {formatTime(movement.createdAt)}
                      {movement.orderNumber ? ` · OS-${movement.orderNumber}` : ""}
                    </p>
                  </div>
                  <Badge tone={movement.type === "entrada" ? "success" : movement.type === "saida" ? "warning" : "neutral"}>
                    {movement.type === "entrada" ? "+" : movement.type === "saida" ? "−" : ""}
                    {movement.quantity}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
