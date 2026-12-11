import "server-only";
import { randomUUID } from "node:crypto";
import type { DatabaseShape } from "@/domain/entities";

export interface AuditEntry {
  tenantId: string;
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  /** Estado anterior relevante (nunca PII desnecessária). */
  before?: unknown;
  /** Estado posterior relevante. */
  after?: unknown;
}

/**
 * Registra auditoria dentro da mesma mutação que alterou o dado.
 * Nunca grave senha, token ou documento completo em `before`/`after`.
 */
export function recordAudit(db: DatabaseShape, entry: AuditEntry, at: string = new Date().toISOString()) {
  db.auditLogs.push({
    id: randomUUID(),
    tenantId: entry.tenantId,
    actorId: entry.actorId,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    before: entry.before,
    after: entry.after,
    createdAt: at,
  });
}
