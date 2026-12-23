import { randomUUID } from "node:crypto";
import type { DatabaseShape, Payment, PaymentMethod } from "@/domain/entities";
import type { WorkOrderStatus } from "@/domain/work-order/status";
import { dateKey, formatBRL } from "@/lib/format";

/** OS elegível para lançamento de conta a receber. */
export interface PaymentOrderOption {
  id: string;
  number: number;
  customerName: string;
  totalCents: number;
  paidCents: number;
  pendingCents: number;
  /** Valor ainda não lançado (total − pago − pendente). */
  balanceCents: number;
  delivered: boolean;
  status: WorkOrderStatus;
}

/**
 * OS com saldo a lançar, entregues primeiro.
 *
 * Regra de negócio: o valor já coberto por conta pendente não entra de novo —
 * `balanceCents` é o que ainda falta faturar. OS cancelada nunca entra.
 */
export function buildPaymentOrderOptions(
  db: DatabaseShape,
  tenantId: string,
  payments: Payment[],
): PaymentOrderOption[] {
  return db.workOrders
    .filter((order) => order.tenantId === tenantId && order.status !== "cancelada")
    .map((order) => {
      const customer = db.customers.find(
        (entry) => entry.tenantId === tenantId && entry.id === order.customerId,
      );
      const orderPayments = payments.filter(
        (payment) => payment.tenantId === tenantId && payment.workOrderId === order.id,
      );
      const paidCents = orderPayments
        .filter((payment) => payment.status === "pago")
        .reduce((sum, payment) => sum + payment.amountCents, 0);
      const pendingCents = orderPayments
        .filter((payment) => payment.status === "pendente")
        .reduce((sum, payment) => sum + payment.amountCents, 0);
      return {
        id: order.id,
        number: order.number,
        customerName: customer?.name ?? "Cliente removido",
        totalCents: order.totalCents,
        paidCents,
        pendingCents,
        balanceCents: Math.max(0, order.totalCents - paidCents - pendingCents),
        delivered: Boolean(order.deliveredAt) || order.status === "entregue",
        status: order.status,
      } satisfies PaymentOrderOption;
    })
    .filter((row) => row.balanceCents > 0)
    .sort((a, b) => Number(b.delivered) - Number(a.delivered) || b.number - a.number);
}

export interface PendingPaymentInput {
  workOrderId: string;
  amountCents: number;
  method: PaymentMethod;
  dueDate: Date;
  actorId: string;
  nowIso?: string;
}

export type PendingPaymentOutcome =
  | { ok: true; paymentId: string; workOrderId: string; duplicate: boolean }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Cria uma conta a receber pendente com as regras de saldo e idempotência no
 * servidor. Nunca aceita status do formulário: a baixa é feita por
 * `markPaymentPaidAction`. Repetir o mesmo lançamento devolve a conta já criada.
 */
export function createPendingPayment(
  db: DatabaseShape,
  tenantId: string,
  input: PendingPaymentInput,
): PendingPaymentOutcome {
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    const message = "Informe um valor maior que zero.";
    return { ok: false, error: message, fieldErrors: { amountCents: [message] } };
  }
  const order = db.workOrders.find(
    (entry) => entry.tenantId === tenantId && entry.id === input.workOrderId,
  );
  if (!order) return { ok: false, error: "Ordem de serviço não encontrada." };
  if (order.status === "cancelada") {
    return { ok: false, error: "Não é possível lançar pagamento em uma ordem cancelada." };
  }

  const dueKey = dateKey(input.dueDate);
  const orderPayments = db.payments.filter(
    (entry) => entry.tenantId === tenantId && entry.workOrderId === order.id,
  );

  const duplicate = orderPayments.find(
    (entry) =>
      entry.status === "pendente" &&
      entry.amountCents === input.amountCents &&
      entry.method === input.method &&
      dateKey(entry.dueDate) === dueKey,
  );
  if (duplicate) {
    return { ok: true, paymentId: duplicate.id, workOrderId: order.id, duplicate: true };
  }

  const paidCents = orderPayments
    .filter((entry) => entry.status === "pago")
    .reduce((sum, entry) => sum + entry.amountCents, 0);
  const pendingCents = orderPayments
    .filter((entry) => entry.status === "pendente")
    .reduce((sum, entry) => sum + entry.amountCents, 0);
  const availableCents = Math.max(0, order.totalCents - paidCents - pendingCents);
  if (input.amountCents > availableCents) {
    const message =
      availableCents > 0
        ? `O valor supera o saldo disponível desta OS (${formatBRL(availableCents)}).`
        : "Esta OS não tem saldo disponível para um novo lançamento.";
    return { ok: false, error: message, fieldErrors: { amountCents: [message] } };
  }

  const nowIso = input.nowIso ?? new Date().toISOString();
  const payment: Payment = {
    id: `pay_${randomUUID()}`,
    tenantId,
    workOrderId: order.id,
    amountCents: input.amountCents,
    method: input.method,
    status: "pendente",
    dueDate: input.dueDate.toISOString(),
    createdAt: nowIso,
  };
  db.payments.push(payment);
  db.auditLogs.push({
    id: randomUUID(),
    tenantId,
    actorId: input.actorId,
    action: "payment.created",
    entity: "Payment",
    entityId: payment.id,
    after: {
      workOrderId: payment.workOrderId,
      amountCents: payment.amountCents,
      method: payment.method,
      status: payment.status,
      dueDate: payment.dueDate,
    },
    createdAt: nowIso,
  });

  return { ok: true, paymentId: payment.id, workOrderId: order.id, duplicate: false };
}
