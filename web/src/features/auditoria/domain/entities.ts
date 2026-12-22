import type { UUID } from "@/shared/domain/tipos";

export interface AuditLog {
  id: UUID;
  tenantId: UUID;
  actorId: UUID;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  createdAt: string;
}
