// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createSeedDatabase } from "@/server/db/seed";
import {
  buildPaymentOrderOptions,
  createPendingPayment,
} from "@/server/services/payment-orders";
import type { Payment } from "@/domain/entities";

const TENANT = "tnt_nimbus";

function makePayment(
  workOrderId: string,
  amountCents: number,
  status: Payment["status"],
  tenantId = TENANT,
): Payment {
  return {
    id: `pay_${workOrderId}_${status}_${amountCents}`,
    tenantId,
    workOrderId,
    amountCents,
    method: "pix",
    status,
    dueDate: "2026-12-20T18:00:00.000Z",
    createdAt: "2026-12-12T12:00:00.000Z",
  };
}

/** Base limpa: sem pagamentos do tenant e com uma OS entregue e outra em aberto. */
function setup() {
  const db = createSeedDatabase();
  db.payments = db.payments.filter((payment) => payment.tenantId !== TENANT);
  const orders = db.workOrders.filter(
    (order) => order.tenantId === TENANT && order.status !== "cancelada",
  );
  const delivered = orders.find((order) => order.status === "entregue") ?? orders[0]!;
  delivered.status = "entregue";
  delivered.deliveredAt ??= "2026-12-10T18:00:00.000Z";
  const open = orders.find((order) => order.id !== delivered.id) ?? orders[1]!;
  open.status = "pronta";
  open.deliveredAt = undefined;
  return { db, delivered, open };
}

describe("OS elegíveis para conta a receber", () => {
  it("calcula o saldo e não recontabiliza conta pendente", () => {
    const { db, delivered } = setup();
    const payments = [
      makePayment(delivered.id, 1_000, "pago"),
      makePayment(delivered.id, 500, "pendente"),
      makePayment(delivered.id, 300, "estornado"),
    ];

    const row = buildPaymentOrderOptions(db, TENANT, payments).find(
      (entry) => entry.id === delivered.id,
    );

    expect(row).toBeTruthy();
    expect(row?.paidCents).toBe(1_000);
    expect(row?.pendingCents).toBe(500);
    expect(row?.balanceCents).toBe(delivered.totalCents - 1_500);
  });

  it("entrega primeiro, ignora outra empresa, OS cancelada e OS quitada", () => {
    const { db, delivered, open } = setup();
    const canceled = db.workOrders.find(
      (order) => order.tenantId === TENANT && order.id !== delivered.id && order.id !== open.id,
    );
    if (canceled) canceled.status = "cancelada";

    open.totalCents = 5_000;
    const payments = [
      makePayment(delivered.id, 999_999, "pago", "tnt_outra"),
      makePayment(open.id, 5_000, "pago"),
    ];

    const rows = buildPaymentOrderOptions(db, TENANT, payments);
    const ids = rows.map((row) => row.id);

    expect(ids).toContain(delivered.id);
    expect(ids).not.toContain(open.id);
    if (canceled) expect(ids).not.toContain(canceled.id);
    const deliveredIndex = rows.findIndex((row) => row.id === delivered.id);
    const firstOpenIndex = rows.findIndex((row) => !row.delivered);
    expect(firstOpenIndex === -1 || deliveredIndex < firstOpenIndex).toBe(true);
    expect(rows[deliveredIndex]?.balanceCents).toBe(delivered.totalCents);
    expect(rows.every((row) => row.balanceCents > 0)).toBe(true);
  });

  it("não vaza OS de outra empresa", () => {
    const { db } = setup();
    const other = db.workOrders.find((order) => order.tenantId !== TENANT);
    if (!other) return;
    const rows = buildPaymentOrderOptions(db, TENANT, []);
    expect(rows.some((row) => row.id === other.id)).toBe(false);
  });
});

describe("createPendingPayment (saldo, idempotência e status no servidor)", () => {
  const dueDate = new Date("2026-12-20T21:00:00.000Z");

  it("rejeita valor acima do saldo disponível e conta já coberta", () => {
    const { db, delivered } = setup();
    const paymentsBefore = db.payments.length;
    const above = createPendingPayment(db, TENANT, {
      workOrderId: delivered.id,
      amountCents: delivered.totalCents + 1,
      method: "pix",
      dueDate,
      actorId: "usr_owner",
    });
    expect(above.ok).toBe(false);
    if (!above.ok) expect(above.error).toMatch(/saldo disponível/);
    expect(db.payments.length).toBe(paymentsBefore);

    const full = createPendingPayment(db, TENANT, {
      workOrderId: delivered.id,
      amountCents: delivered.totalCents,
      method: "pix",
      dueDate,
      actorId: "usr_owner",
    });
    expect(full.ok).toBe(true);

    const second = createPendingPayment(db, TENANT, {
      workOrderId: delivered.id,
      amountCents: 100,
      method: "boleto",
      dueDate: new Date("2026-12-21T21:00:00.000Z"),
      actorId: "usr_owner",
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toMatch(/não tem saldo disponível/);
  });

  it("retry idempotente devolve a mesma conta sem duplicar", () => {
    const { db, delivered } = setup();
    const input = {
      workOrderId: delivered.id,
      amountCents: Math.min(5_000, delivered.totalCents),
      method: "pix" as const,
      dueDate,
      actorId: "usr_owner",
    };
    const first = createPendingPayment(db, TENANT, input);
    const countAfterFirst = db.payments.length;
    const retry = createPendingPayment(db, TENANT, input);
    expect(first.ok).toBe(true);
    expect(retry.ok).toBe(true);
    if (first.ok && retry.ok) {
      expect(retry.paymentId).toBe(first.paymentId);
      expect(retry.duplicate).toBe(true);
      expect(first.duplicate).toBe(false);
    }
    expect(db.payments.length).toBe(countAfterFirst);
  });

  it("nasce sempre pendente, sem paidAt, e registra auditoria", () => {
    const { db, delivered } = setup();
    const created = createPendingPayment(db, TENANT, {
      workOrderId: delivered.id,
      amountCents: 100,
      method: "pix",
      dueDate,
      actorId: "usr_owner",
    });
    expect(created.ok).toBe(true);
    const payment = db.payments.find((entry) => entry.tenantId === TENANT && entry.amountCents === 100 && entry.workOrderId === delivered.id);
    expect(payment?.status).toBe("pendente");
    expect(payment?.paidAt).toBeUndefined();
    expect(db.auditLogs.some((log) => log.action === "payment.created" && log.entityId === payment?.id)).toBe(true);
  });

  it("recusa valor inválido, OS cancelada e OS de outro tenant", () => {
    const { db, delivered } = setup();
    const canceled = db.workOrders.find((order) => order.tenantId === TENANT && order.status === "cancelada");
    if (!canceled) {
      delivered.status = "cancelada";
    }
    const target = canceled ?? delivered;
    const invalid = createPendingPayment(db, TENANT, {
      workOrderId: delivered.id === target.id ? "os_inexistente" : delivered.id,
      amountCents: 0,
      method: "pix",
      dueDate,
      actorId: "usr_owner",
    });
    expect(invalid.ok).toBe(false);
    const onCanceled = createPendingPayment(db, TENANT, {
      workOrderId: target.id,
      amountCents: 100,
      method: "pix",
      dueDate,
      actorId: "usr_owner",
    });
    expect(onCanceled.ok).toBe(false);
    const other = db.workOrders.find((order) => order.tenantId !== TENANT);
    if (other) {
      const cross = createPendingPayment(db, TENANT, {
        workOrderId: other.id,
        amountCents: 100,
        method: "pix",
        dueDate,
        actorId: "usr_owner",
      });
      expect(cross.ok).toBe(false);
    }
  });
});
