import type { UUID } from "@/shared/domain/tipos";

export interface StockItem {
  id: UUID;
  tenantId: UUID;
  name: string;
  category?: "insumo" | "peca" | "gas" | "epi" | "outro";
  unit: string;
  balance: number;
  minimum: number;
  costCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: UUID;
  tenantId: UUID;
  stockItemId: UUID;
  type: "entrada" | "saida" | "ajuste";
  quantity: number;
  reason?: string;
  workOrderId?: UUID;
  equipmentId?: UUID;
  createdAt: string;
  createdBy: UUID;
}
