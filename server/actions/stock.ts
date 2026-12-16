"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { mutateDbForTenant } from "@/server/db/store";
import { requireActionUser } from "@/server/auth/session";
import { assertCan } from "@/domain/permissions";
import { stockMovementFormSchema } from "@/lib/schemas";
import { formatNumber } from "@/lib/format";
import { recordAudit } from "@/server/services/audit";
import type { StockMovement } from "@/domain/entities";

export interface StockActionState {
  error?: string;
  ok?: boolean;
  fieldErrors?: Record<string, string[]>;
}

function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export async function createStockMovementAction(
  _prev: StockActionState,
  formData: FormData,
): Promise<StockActionState> {
  const user = await requireActionUser();
  assertCan(user.role, "stock:write");

  const parsed = stockMovementFormSchema.safeParse({
    stockItemId: String(formData.get("stockItemId") ?? "").trim(),
    type: String(formData.get("type") ?? "").trim(),
    quantity: String(formData.get("quantity") ?? "").trim(),
    reason: String(formData.get("reason") ?? "").trim(),
  });

  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const nowIso = new Date().toISOString();

  let outcome: { error?: string; stockItemId?: string };
  try {
    outcome = await mutateDbForTenant<{ error?: string; stockItemId?: string }>(user.tenantId, (db) => {
      const item = db.stockItems.find(
        (entry) => entry.tenantId === user.tenantId && entry.id === parsed.data.stockItemId,
      );
      if (!item) return { error: "Item de estoque não encontrado." };

      const before = { balance: item.balance };
      const quantity = roundQuantity(parsed.data.quantity);

      let nextBalance = item.balance;
      if (parsed.data.type === "entrada") {
        nextBalance = roundQuantity(item.balance + quantity);
      } else if (parsed.data.type === "saida") {
        nextBalance = roundQuantity(item.balance - quantity);
        if (nextBalance < 0) {
          return {
            error: `Estoque insuficiente: saldo atual de ${formatNumber(item.balance, 3)} ${item.unit}.`,
          };
        }
      } else {
        nextBalance = quantity;
      }

      if (!Number.isFinite(nextBalance) || nextBalance < 0) {
        return { error: "Quantidade inválida para este movimento." };
      }

      item.balance = nextBalance;
      item.updatedAt = nowIso;

      const movement: StockMovement = {
        id: `stm_${randomUUID()}`,
        tenantId: user.tenantId,
        stockItemId: item.id,
        type: parsed.data.type,
        quantity,
        reason: parsed.data.reason,
        createdAt: nowIso,
        createdBy: user.id,
      };
      db.stockMovements.push(movement);

      recordAudit(
        db,
        {
          tenantId: user.tenantId,
          actorId: user.id,
          action: "stock.movement",
          entity: "StockItem",
          entityId: item.id,
          before,
          after: {
            balance: item.balance,
            movementType: movement.type,
            quantity: movement.quantity,
            reason: movement.reason,
          },
        },
        nowIso,
      );

      return { stockItemId: item.id };
    });
  } catch (error) {
    console.error("[stock:movement]", error);
    return { error: "Não foi possível registrar o movimento de estoque. Tente novamente." };
  }

  if (outcome.error) return { error: outcome.error };

  revalidatePath("/estoque");
  revalidatePath("/");

  return { ok: true };
}
