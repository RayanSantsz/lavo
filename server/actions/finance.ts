"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { mutateDbForTenant } from "@/server/db/store";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { paymentFormSchema } from "@/lib/schemas";
import { parseCurrencyToCents } from "@/lib/masks";
import { recordAudit } from "@/server/services/audit";
import { parseDateOnly } from "@/server/services/dates";
import type { Payment } from "@/domain/entities";

export interface PaymentActionState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

/** Aceita tanto centavos puros ("12000") quanto valor mascarado ("R$ 120,00"). */
function readCents(value: FormDataEntryValue | null): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^-?\d+$/.test(raw)) return raw;
  return String(parseCurrencyToCents(raw));
}

export async function markPaymentPaidAction(paymentId: string): Promise<{ error?: string }> {
  const user = await requireActionUser();
  assertCan(user.role, "finance:write");

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; workOrderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; workOrderId?: string }>(user.tenantId, (db) => {
      const payment = db.payments.find((entry) => entry.tenantId === user.tenantId && entry.id === paymentId);
      if (!payment) return { error: "Pagamento não encontrado." };

      // Idempotente: repetir o clique não duplica nem altera a data de baixa.
      if (payment.status === "pago") return { workOrderId: payment.workOrderId };

      if (payment.status === "estornado") {
        return { error: "Pagamento estornado não pode ser recebido. Registre um novo pagamento." };
      }

      const before = { status: payment.status, paidAt: payment.paidAt };
      payment.status = "pago";
      payment.paidAt = nowIso;

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "payment.paid",
          entity: "Payment",
          entityId: payment.id,
          before,
          after: { status: payment.status, paidAt: payment.paidAt, amountCents: payment.amountCents },
        },
        nowIso,
      );

      return { workOrderId: payment.workOrderId };
    });
  } catch (error) {
    console.error("[finance:mark-paid]", error);
    return { error: "Não foi possível registrar o recebimento. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/financeiro");
  revalidatePath("/");
  if (outcome.workOrderId) {
    revalidatePath(`/ordens/${outcome.workOrderId}`);
    revalidatePath("/entregas");
  }

  return {};
}

export async function createPaymentAction(
  _prev: PaymentActionState,
  formData: FormData,
): Promise<PaymentActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "finance:write");

  const parsed = paymentFormSchema.safeParse({
    workOrderId: String(formData.get("workOrderId") ?? "").trim(),
    amountCents: readCents(formData.get("amountCents")),
    method: String(formData.get("method") ?? "").trim(),
    dueDate: String(formData.get("dueDate") ?? "").trim(),
    status: String(formData.get("status") ?? "").trim() || undefined,
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const dueDate = parseDateOnly(parsed.data.dueDate, 18);
  if (!dueDate) {
    return { fieldErrors: { dueDate: ["Informe uma data de vencimento válida."] } };
  }

  const nowIso = new Date().toISOString();
  const status = parsed.data.status ?? "pendente";

  let outcome: { error?: string; paymentId?: string; workOrderId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; paymentId?: string; workOrderId?: string }>(user.tenantId, (db) => {
      const order = db.workOrders.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === parsed.data.workOrderId,
      );
      if (!order) return { error: "Ordem de serviço não encontrada." };
      if (order.status === "cancelada") {
        return { error: "Não é possível lançar pagamento em uma ordem cancelada." };
      }

      const payment: Payment = {
        id: `pay_${randomUUID()}`,
        tenantId: user.tenantId,
        workOrderId: order.id,
        amountCents: parsed.data.amountCents,
        method: parsed.data.method,
        status,
        dueDate: dueDate.toISOString(),
        paidAt: status === "pago" ? nowIso : undefined,
        createdAt: nowIso,
      };

      db.payments.push(payment);
      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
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
        },
        nowIso,
      );

      return { paymentId: payment.id, workOrderId: order.id };
    });
  } catch (error) {
    console.error("[finance:create-payment]", error);
    return { error: "Não foi possível criar o pagamento. Tente novamente em instantes." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/financeiro");
  revalidatePath("/");
  if (outcome.workOrderId) {
    revalidatePath(`/ordens/${outcome.workOrderId}`);
    revalidatePath("/entregas");
  }

  return { ok: true };
}
