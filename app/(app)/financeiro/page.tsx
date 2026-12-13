import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Filter,
  Info,
  Receipt,
  Layers,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { getFinance, getStock } from "@/server/data/queries";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SearchForm } from "@/components/ui/search-form";
import { formatBRL, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { CashflowChart } from "@/components/feature/finance/cashflow-chart";
import { MarkPaidButton } from "@/components/feature/finance/mark-paid-button";
import { PaymentDialog } from "@/components/feature/finance/payment-dialog";
import { can } from "@/domain/permissions";
import { onlyDigits } from "@/lib/masks";

export const metadata: Metadata = { title: "Financeiro" };

const TABS = [
  { id: "visao", label: "Visão financeira" },
  { id: "receber", label: "Contas a receber" },
  { id: "despesas", label: "Despesas" },
  { id: "estoque", label: "Estoque" },
] as const;

function paymentTone(status: string, dueDate?: string) {
  if (status === "pago") return { label: "Pago", tone: "success" as const };
  if (status === "estornado") return { label: "Estornado", tone: "neutral" as const };
  if (dueDate && new Date(dueDate).getTime() < Date.now()) return { label: "Atrasado", tone: "danger" as const };
  return { label: "Em aberto", tone: "warning" as const };
}

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const tab = typeof params.aba === "string" && TABS.some((entry) => entry.id === params.aba) ? params.aba : "visao";
  const q = typeof params.q === "string" ? params.q : "";
  const [finance, stock] = await Promise.all([getFinance(user.tenantId), getStock(user.tenantId)]);
  const canFinance = can(user.role, "finance:write");

  const payments = finance.payments.filter((payment) => {
    if (!q) return true;
    const term = q.toLowerCase();
    return (
      payment.customerName.toLowerCase().includes(term) ||
      String(payment.orderNumber).includes(term)
    );
  });
  const receivableRows = payments.filter((payment) => payment.status !== "estornado");
  const materialCost = stock.movements
    .filter((movement) => movement.type === "saida")
    .reduce((sum, movement) => {
      const item = stock.items.find((stockItem) => stockItem.id === movement.stockItemId);
      return sum + (item ? item.costCents * movement.quantity : 0);
    }, 0);
  const lowStock = stock.items.filter((item) => item.balance <= item.minimum);
  const materialsByOrder = stock.movements
    .filter((movement) => movement.type === "saida" && movement.workOrderId)
    .slice(0, 4);

  function tabHref(id: string) {
    const search = new URLSearchParams();
    search.set("aba", id);
    if (q) search.set("q", q);
    return `/financeiro?${search.toString()}`;
  }

  return (
    <div className="flex flex-col gap-6 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-display font-extrabold tracking-[-0.03em] text-fg">Financeiro e materiais</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canFinance && finance.paymentOrders.length > 0 ? (
            <PaymentDialog orders={finance.paymentOrders} />
          ) : null}
          <label className="inline-flex items-center gap-2 rounded-field border border-border bg-surface px-3 py-2 text-body text-fg-soft">
            <CalendarDays className="size-4" aria-hidden="true" />
            <span className="sr-only">Período</span>
            <select className="h-6 cursor-pointer bg-transparent text-body font-medium text-fg focus:outline-none" defaultValue="mes">
              <option value="mes">Este mês</option>
              <option value="anterior">Mês anterior</option>
              <option value="trimestre">Últimos 3 meses</option>
            </select>
          </label>
        </div>
      </div>

      <nav aria-label="Seções do financeiro" className="flex flex-wrap items-center gap-1">
        {TABS.map((entry) => (
          <Link
            key={entry.id}
            href={tabHref(entry.id)}
            aria-current={tab === entry.id ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center rounded-pill px-4 text-body font-semibold transition-fast",
              tab === entry.id
                ? "bg-primary text-on-primary"
                : "text-fg-soft hover:bg-surface-hover hover:text-fg",
            )}
          >
            {entry.label}
          </Link>
        ))}
      </nav>

      {tab !== "estoque" && tab !== "despesas" ? (
        <>
          <section aria-label="Indicadores financeiros" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Recebido no mês", value: formatBRL(finance.receivedThisMonthCents, { compact: true }), icon: Wallet },
              { label: "A receber", value: formatBRL(finance.receivableCents, { compact: true }), icon: Receipt },
              { label: "Despesas", value: formatBRL(finance.expensesThisMonthCents, { compact: true }), icon: TrendingDown },
              { label: "Margem estimada", value: `${finance.marginPercent}%`, icon: BarChart3 },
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

          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <CardHeader
                icon={FileCheck2}
                title="Contratos preventivos"
                description="Receita recorrente e faturas do contrato"
              />
              <Link href="/contratos" className="text-caption font-semibold text-accent hover:underline">Ver contratos</Link>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-field bg-surface-sunken p-3">
                <p className="text-caption text-fg-soft">Receita recorrente</p>
                <p className="text-title font-extrabold text-fg tabular">{formatBRL(finance.contractMrrCents, { compact: true })}</p>
                <p className="text-caption text-fg-muted">equivalente mensal</p>
              </div>
              <div className="rounded-field bg-surface-sunken p-3">
                <p className="text-caption text-fg-soft">Contratos a receber</p>
                <p className="text-title font-extrabold text-fg tabular">{formatBRL(finance.contractReceivableCents, { compact: true })}</p>
                <p className="text-caption text-fg-muted">faturas abertas</p>
              </div>
              <div className="rounded-field bg-surface-sunken p-3">
                <p className="text-caption text-fg-soft">Faturas abertas</p>
                <p className="text-title font-extrabold text-fg tabular">{finance.contractInvoices.filter((invoice) => invoice.status !== "paga").length}</p>
                <p className="text-caption text-fg-muted">no contrato</p>
              </div>
            </div>
            {finance.contractInvoices.length > 0 ? (
              <ul className="mt-3 divide-y divide-border">
                {finance.contractInvoices.slice(0, 4).map((invoice) => (
                  <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <Link href={`/contratos/${invoice.contractId}`} className="min-w-0">
                      <span className="block text-body font-semibold text-fg">{invoice.contractCode} · {invoice.customerName}</span>
                      <span className="block text-caption text-fg-soft">competência {invoice.periodKey} · vence {formatDate(invoice.dueDate)}</span>
                    </Link>
                    <span className="flex items-center gap-2">
                      <span className="text-body font-semibold text-fg tabular">{formatBRL(invoice.amountCents)}</span>
                      <Badge tone={invoice.status === "paga" ? "success" : invoice.status === "vencida" ? "danger" : "warning"} dot={false}>
                        {invoice.status === "paga" ? "Paga" : invoice.status === "vencida" ? "Vencida" : "Aberta"}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>

          <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
            <div className="flex min-w-0 flex-col gap-5">
              <Card className="p-5 sm:p-6">
                <CardHeader
                  icon={BarChart3}
                  title="Fluxo de caixa do mês"
                  description="Receitas e despesas por semana"
                  action={
                    <select
                      aria-label="Período do fluxo"
                      className="h-9 rounded-field border border-border bg-surface px-2.5 text-caption font-semibold text-fg-soft"
                      defaultValue="mes"
                    >
                      <option value="mes">Este mês</option>
                    </select>
                  }
                />
                <CashflowChart data={finance.weekly} />
              </Card>

              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3 sm:p-6 sm:pb-3">
                  <div>
                    <h2 className="text-heading font-bold text-fg">Contas a receber</h2>
                    <p className="text-caption text-fg-soft">Recebimentos de serviços (OS)</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SearchForm
                      basePath="/financeiro"
                      defaultValue={q}
                      placeholder="Buscar cliente, OS…"
                      params={{ aba: tab }}
                    />
                    <button
                      type="button"
                      className="inline-flex h-11 items-center gap-2 rounded-field border border-border bg-surface px-3 text-body font-semibold text-fg-soft"
                    >
                      <Filter className="size-4" aria-hidden="true" />
                      Filtros
                    </button>
                  </div>
                </div>

                <TableWrap className="rounded-none border-x-0 border-b-0">
                  <Table caption="Contas a receber">
                    <THead>
                      <TR>
                        <TH>Cliente</TH>
                        <TH>OS</TH>
                        <TH>Vencimento</TH>
                        <TH>Forma</TH>
                        <TH align="right">Valor</TH>
                        <TH>Status</TH>
                        <TH align="right">Ações</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {receivableRows.slice(0, tab === "receber" ? 30 : 5).map((payment) => {
                        const tone = paymentTone(payment.status, payment.dueDate);
                        return (
                          <TR key={payment.id} interactive>
                            <TD className="font-medium text-fg">{payment.customerName}</TD>
                            <TD>
                              <Link href={`/ordens/${payment.workOrderId}`} className="font-semibold text-accent hover:underline">
                                OS-{payment.orderNumber}
                              </Link>
                            </TD>
                            <TD>{formatDate(payment.dueDate)}</TD>
                            <TD className="capitalize">{payment.method === "cartao" ? "Cartão" : payment.method}</TD>
                            <TD align="right" className="font-semibold text-fg tabular">
                              {formatBRL(payment.amountCents)}
                            </TD>
                            <TD>
                              <Badge tone={tone.tone}>{tone.label}</Badge>
                            </TD>
                            <TD align="right">
                              {payment.status === "pendente" ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  {payment.customerPhone ? (
                                    <a
                                      href={`https://wa.me/${onlyDigits(payment.customerPhone)}?text=${encodeURIComponent(
                                        `Olá, ${payment.customerName.split(" ")[0]}! Passando para lembrar do pagamento de ${formatBRL(payment.amountCents)} referente à OS-${payment.orderNumber}.`,
                                      )}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex min-h-9 items-center gap-1.5 rounded-pill border border-border px-3 text-caption font-semibold text-fg-soft transition-fast hover:border-border-strong hover:text-fg"
                                    >
                                      Lembrar
                                    </a>
                                  ) : null}
                                  <MarkPaidButton paymentId={payment.id} amountCents={payment.amountCents} />
                                </div>
                              ) : (
                                <span className="text-fg-muted">—</span>
                              )}
                            </TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                </TableWrap>
              </Card>
            </div>

            <div className="flex flex-col gap-5">
              <Card className="p-5 sm:p-6">
                <CardHeader
                  icon={Layers}
                  title="Estoque mínimo"
                  description="Itens com saldo igual ou abaixo do mínimo."
                />
                <TableWrap className="mt-3 rounded-field">
                  <Table>
                    <THead>
                      <TR>
                        <TH>Item</TH>
                        <TH align="right">Saldo</TH>
                        <TH align="right">Mínimo</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {lowStock.slice(0, 4).map((item) => (
                        <TR key={item.id}>
                          <TD className="text-fg">{item.name}</TD>
                          <TD align="right" className="font-semibold text-danger tabular">
                            {item.balance} {item.unit}
                          </TD>
                          <TD align="right" className="tabular">
                            {item.minimum} {item.unit}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
                <Link href="/estoque" className="mt-3 inline-flex items-center gap-1 text-caption font-semibold text-accent hover:underline">
                  Ver estoque
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Card>

              <Card className="p-5 sm:p-6">
                <CardHeader icon={Layers} title="Materiais por OS" description="Consumo de insumos nos serviços." />
                <div className="mt-3 flex flex-col divide-y divide-border">
                  {materialsByOrder.map((movement) => (
                    <div key={movement.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-caption font-semibold text-accent">OS-{movement.orderNumber}</p>
                        <p className="truncate text-body text-fg">{movement.itemName}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-caption text-fg-muted">Consumido</p>
                        <p className="text-body font-semibold text-fg tabular">{movement.quantity}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 sm:p-6">
                <CardHeader icon={TrendingUp} title="Rentabilidade do serviço" description="Médias dos serviços concluídos no mês." />
                <dl className="mt-3 flex flex-col divide-y divide-border">
                  {[
                    ["Ticket médio", formatBRL(finance.ticketAverageCents, { compact: true })],
                    ["Custo de materiais", formatBRL(materialCost, { compact: true })],
                    ["Receita do mês", formatBRL(finance.receivedThisMonthCents, { compact: true })],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-body text-fg-soft">{label}</dt>
                      <dd className="text-body font-semibold text-fg tabular">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Card>

              <Card className="p-5">
                <p className="flex items-start gap-2 text-caption text-fg-soft">
                  <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>
                    <strong className="text-fg">Caixa da empresa ≠ retirada do proprietário.</strong> Os valores exibidos
                    são movimentações da empresa. A retirada (pró-labore) é registrada separadamente e não compõe o
                    resultado operacional.
                  </span>
                </p>
              </Card>
            </div>
          </div>
        </>
      ) : null}

      {tab === "despesas" ? (
        <Card>
          <div className="p-5 pb-0 sm:p-6 sm:pb-0">
            <CardHeader icon={Receipt} title="Despesas do mês" description={`${finance.expenses.length} lançamentos pagos`} />
          </div>
          <TableWrap className="mt-4 rounded-none border-x-0 border-b-0">
            <Table>
              <THead>
                <TR>
                  <TH>Descrição</TH>
                  <TH>Categoria</TH>
                  <TH>Vencimento</TH>
                  <TH align="right">Valor</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {finance.expenses.map((expense) => (
                  <TR key={expense.id}>
                    <TD className="font-medium text-fg">{expense.description}</TD>
                    <TD>{expense.category}</TD>
                    <TD>{formatDate(expense.dueDate)}</TD>
                    <TD align="right" className="font-semibold text-fg tabular">
                      {formatBRL(expense.amountCents)}
                    </TD>
                    <TD>
                      <Badge tone="success">Pago</Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        </Card>
      ) : null}

      {tab === "estoque" ? (
        <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
          <Card>
            <div className="p-5 pb-3 sm:p-6 sm:pb-3">
              <CardHeader icon={Layers} title="Estoque de materiais" description={`${stock.items.length} itens cadastrados`} />
            </div>
            <TableWrap className="rounded-none border-x-0 border-b-0">
              <Table>
                <THead>
                  <TR>
                    <TH>Item</TH>
                    <TH align="right">Saldo</TH>
                    <TH align="right">Mínimo</TH>
                    <TH align="right">Custo</TH>
                  </TR>
                </THead>
                <TBody>
                  {stock.items.map((item) => (
                    <TR key={item.id}>
                      <TD className="font-medium text-fg">{item.name}</TD>
                      <TD align="right" className={cn("tabular", item.balance <= item.minimum && "font-semibold text-danger")}>
                        {item.balance} {item.unit}
                      </TD>
                      <TD align="right" className="tabular">
                        {item.minimum} {item.unit}
                      </TD>
                      <TD align="right" className="tabular">
                        {formatBRL(item.costCents)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          </Card>

          <Card className="p-5 sm:p-6">
            <CardHeader icon={CheckCircle2} title="Últimas movimentações" description="Entradas, saídas e ajustes" />
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {stock.movements.slice(0, 10).map((movement) => (
                <li key={movement.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-body font-medium text-fg">{movement.itemName}</p>
                    <p className="truncate text-caption text-fg-muted">
                      {movement.reason ?? movement.type}
                      {movement.orderNumber ? ` · OS-${movement.orderNumber}` : ""}
                    </p>
                  </div>
                  <span className={cn("text-body font-semibold tabular", movement.type === "entrada" ? "text-success" : "text-fg")}>
                    {movement.type === "entrada" ? "+" : movement.type === "saida" ? "−" : ""}
                    {movement.quantity}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
