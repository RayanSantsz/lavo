import "server-only";
import { randomUUID } from "node:crypto";
import type { Customer, DatabaseShape, Quote, WorkOrder, WorkOrderItem } from "@/domain/entities";
import { computeMacroStatus, type WorkOrderStage } from "@/domain/work-order/status";
import { checklistForServices } from "@/domain/checklists";
import { serviceLineForCategory } from "@/domain/services";
import { itemSubtotal } from "@/domain/quote";
import { planFor } from "@/domain/plans";
import { monthKey } from "@/lib/format";
import { recordAudit } from "@/server/services/audit";
import { deadlineInDays } from "@/server/services/dates";

export interface QuotaState {
  planName: string;
  limit: number;
  used: number;
  remaining: number;
  exceeded: boolean;
}

/**
 * Cota mensal de ordens de serviço do plano vigente do tenant.
 * Conta toda OS criada no mês (inclusive canceladas), igual ao medidor da
 * tela de assinatura (`getBilling`), para o número exibido bater com a regra.
 */
export function workOrderQuota(db: DatabaseShape, tenantId: string, now: Date = new Date()): QuotaState {
  const subscription = db.subscriptions.find((entry) => entry.tenantId === tenantId);
  const tenant = db.tenants.find((entry) => entry.id === tenantId);
  const plan = planFor(subscription?.plan ?? tenant?.plan ?? "essencial");
  const currentMonth = monthKey(now);
  const used = db.workOrders.filter(
    (order) => order.tenantId === tenantId && monthKey(order.createdAt) === currentMonth,
  ).length;
  const limit = plan.limits.workOrdersPerMonth;
  return {
    planName: plan.name,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    exceeded: used >= limit,
  };
}

export function quotaErrorMessage(quota: QuotaState): string {
  return `Limite do plano ${quota.planName} atingido: ${quota.limit} ordens de serviço por mês (${quota.used} já criadas). Faça upgrade em Assinatura para continuar criando OS.`;
}

/** Próximo número sequencial por tenant. Deve ser chamado dentro da mutação. */
export function nextWorkOrderNumber(db: DatabaseShape, tenantId: string): number {
  const highest = db.workOrders.reduce(
    (max, order) => (order.tenantId === tenantId && order.number > max ? order.number : max),
    0,
  );
  return highest + 1;
}

/** Próximo número sequencial de orçamento por tenant. */
export function nextQuoteNumber(db: DatabaseShape, tenantId: string): number {
  const highest = db.quotes.reduce(
    (max, quote) => (quote.tenantId === tenantId && quote.number > max ? quote.number : max),
    0,
  );
  return highest + 1;
}

/** OS ativa (não cancelada) gerada por um orçamento — chave de idempotência. */
export function findActiveOrderForQuote(
  db: DatabaseShape,
  tenantId: string,
  quoteId: string,
): WorkOrder | undefined {
  return db.workOrders.find(
    (order) => order.tenantId === tenantId && order.quoteId === quoteId && order.status !== "cancelada",
  );
}

/**
 * Distribui o valor dos itens do orçamento entre as linhas proporcionalmente
 * ao subtotal, para que a soma dos itens da OS seja igual ao valor dos itens
 * aprovado (o desconto não fica órfão). O deslocamento não entra aqui: ele é
 * copiado separado para a OS. Diferença de arredondamento cai na última linha.
 * Linhas sem valor recebem 1 centavo para não gerar item zerado.
 */
function allocateLinePrices(quote: Quote): number[] {
  const subtotals = quote.items.map((item) => itemSubtotal(item));
  const travelCents = quote.travel?.totalCents ?? 0;
  const merchandiseCents = Math.max(0, quote.totalCents - travelCents);
  const subtotal = subtotals.reduce((sum, value) => sum + value, 0);
  if (subtotal <= 0) return quote.items.map(() => 1);

  const prices = subtotals.map((value) => Math.max(1, Math.round((value * merchandiseCents) / subtotal)));
  const allocated = prices.reduce((sum, value) => sum + value, 0);
  const difference = merchandiseCents - allocated;
  const lastIndex = prices.length - 1;
  if (difference !== 0 && lastIndex >= 0) {
    prices[lastIndex] = Math.max(1, (prices[lastIndex] ?? 1) + difference);
  }
  return prices;
}

export interface CreateFromQuoteInput {
  db: DatabaseShape;
  tenantId: string;
  quote: Quote;
  customer: Customer;
  actorId: string;
  now: string;
  source: "convert" | "public";
  approverName?: string;
}

export interface CreateFromQuoteResult {
  error?: string;
  order?: WorkOrder;
  created: boolean;
}

/**
 * Cria a OS de um orçamento aprovado. Idempotente: se já existe OS ativa da
 * quote, devolve a existente sem duplicar. Deve rodar dentro de `mutateDb`.
 */
export function createWorkOrderFromQuote(input: CreateFromQuoteInput): CreateFromQuoteResult {
  const { db, tenantId, quote, customer, actorId, now } = input;

  const existing = findActiveOrderForQuote(db, tenantId, quote.id);
  if (existing) return { order: existing, created: false };

  const quota = workOrderQuota(db, tenantId, new Date(now));
  if (quota.exceeded) return { error: quotaErrorMessage(quota), created: false };

  const prices = allocateLinePrices(quote);
  const line = quote.line ?? quote.items[0]?.line ?? serviceLineForCategory(quote.items[0]?.category ?? "outro");
  const items: WorkOrderItem[] = quote.items.map((item, index) => {
    const stage: WorkOrderStage = "recebido";
    const itemLine = item.line ?? serviceLineForCategory(item.category);
    return {
      id: randomUUID(),
      piece: item.description,
      line: itemLine,
      services: [item.category],
      equipmentId: item.equipmentId,
      checklist: itemLine === "climatizacao" ? checklistForServices([item.category]) : undefined,
      stage,
      priceCents: prices[index] ?? Math.max(1, itemSubtotal(item)),
      stageHistory: [{ stage, at: now, by: actorId }],
    };
  });

  const totalCents = items.reduce((sum, item) => sum + item.priceCents, 0);
  const travel = quote.travel ? { ...quote.travel } : undefined;
  const travelCents = travel?.totalCents ?? 0;
  const site = quote.siteId ? db.sites.find((entry) => entry.id === quote.siteId) : undefined;

  const order: WorkOrder = {
    id: `os_${randomUUID()}`,
    tenantId,
    number: nextWorkOrderNumber(db, tenantId),
    customerId: quote.customerId,
    quoteId: quote.id,
    line,
    siteId: site?.id,
    status: "aprovada",
    items,
    deadline: deadlineInDays(7, new Date(now)),
    address: site?.address ? { ...site.address } : customer.address ? { ...customer.address } : undefined,
    totalCents: totalCents + travelCents,
    travel,
    notes: quote.notes,
    createdAt: now,
    updatedAt: now,
    createdBy: actorId,
  };

  db.workOrders.push(order);
  recordAudit(
    db,
    {
      tenantId,
      actorId,
      action: "work_order.created",
      entity: "WorkOrder",
      entityId: order.id,
      after: {
        number: order.number,
        quoteId: quote.id,
        source: input.source,
        status: order.status,
        totalCents: order.totalCents,
        travelCents,
        approver: input.approverName || undefined,
      },
    },
    now,
  );

  return { order, created: true };
}

export interface MacroStatusResult {
  changed: boolean;
  before: WorkOrder["status"];
  status: WorkOrder["status"];
}

/**
 * Recalcula o status macro a partir das etapas dos itens.
 * Nunca sobrescreve status finais (pronta/entregue/cancelada) porque
 * `computeMacroStatus` devolve o fallback nesses casos.
 */
export function recalculateMacroStatus(order: WorkOrder, now: string): MacroStatusResult {
  const before = order.status;
  const status = computeMacroStatus(order.items, before);
  if (status === before) return { changed: false, before, status };
  order.status = status;
  order.updatedAt = now;
  return { changed: true, before, status };
}

/** Força todos os itens para a etapa "entrega" (usado ao marcar a OS como pronta). */
export function forceItemsToDelivery(order: WorkOrder, actorId: string, now: string) {
  for (const item of order.items) {
    if (item.stage === "entrega") continue;
    item.stage = "entrega";
    item.stageHistory.push({ stage: "entrega", at: now, by: actorId });
  }
  order.updatedAt = now;
}
