import type { DatabaseShape, Photo, Role } from "@/domain/entities";
import { can, orderReadScope } from "@/domain/permissions";

/**
 * Técnico (`orders:read:own`) só acessa foto de OS atribuída a ele, ou de
 * orçamento que originou uma OS sua não cancelada. Quem tem `orders:read` vê
 * todas as fotos do tenant. Função pura para ser testada sem HTTP.
 */
export function canReadPhotoInDb(
  role: Role,
  userId: string,
  db: DatabaseShape,
  tenantId: string,
  photo: Pick<Photo, "tenantId" | "workOrderId" | "quoteId">,
): boolean {
  if (photo.tenantId !== tenantId) return false;
  if (can(role, "orders:read")) return true;
  if (orderReadScope(role, userId).assigneeId !== userId) return false;
  const orders = db.workOrders.filter(
    (entry) => entry.tenantId === tenantId && entry.assigneeId === userId,
  );
  if (photo.workOrderId) return orders.some((entry) => entry.id === photo.workOrderId);
  return Boolean(
    photo.quoteId &&
      orders.some((entry) => entry.quoteId === photo.quoteId && entry.status !== "cancelada"),
  );
}
