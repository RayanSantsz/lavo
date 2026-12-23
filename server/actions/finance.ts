"use server";

import { revalidatePath } from "next/cache";
import { mutateDbForTenant } from "@/server/db/store";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { paymentFormSchema } from "@/lib/schemas";
import { parseCurrencyToCents } from "@/lib/masks";
import { recordAudit } from "@/server/services/audit";
import { parseDateOnly } from "@/server/services/dates";
import { createPendingPayment } from "@/server/services/payment-orders";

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
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const dueDate = parseDateOnly(parsed.data.dueDate, 18);
  if (!dueDate) {
    return { fieldErrors: { dueDate: ["Informe uma data de vencimento válida."] } };
  }

  const nowIso = new Date().toISOString();

  let outcome: {
    error?: string;
    fieldErrors?: Record<string, string[]>;
    paymentId?: string;
    workOrderId?: string;
  };
  try {
    outcome = await mutateDbForTenant<{
      error?: string;
      fieldErrors?: Record<string, string[]>;
      paymentId?: string;
      workOrderId?: string;
    }>(user.tenantId, (db) => {
      // Regras de saldo, idempotência e status ficam no serviço puro (testado).
      const planned = createPendingPayment(db, user.tenantId, {
        workOrderId: parsed.data.workOrderId,
        amountCents: parsed.data.amountCents,
        method: parsed.data.method,
        dueDate,
        actorId: user.id,
        nowIso,
      });
      if (!planned.ok) {
        return { error: planned.error, fieldErrors: planned.fieldErrors };
      }
      return { paymentId: planned.paymentId, workOrderId: planned.workOrderId };
    });
  } catch (error) {
    console.error("[finance:create-payment]", error);
    return { error: "Não foi possível criar o pagamento. Tente novamente em instantes." };
  }

  if (outcome.error) {
    return { error: outcome.error, fieldErrors: outcome.fieldErrors };
  }

  revalidatePath("/financeiro");
  revalidatePath("/");
  if (outcome.workOrderId) {
    revalidatePath(`/ordens/${outcome.workOrderId}`);
    revalidatePath("/entregas");
  }

  return { ok: true };
}
