import type { DatabaseShape, Payment } from "@/domain/entities";
import type { WorkOrderStatus } from "@/domain/work-order/status";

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
