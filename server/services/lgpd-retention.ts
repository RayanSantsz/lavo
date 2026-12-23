import type { DatabaseShape } from "@/domain/entities";

/**
 * Retenção e expurgo LGPD (A-03): regras puras aplicadas sobre o documento.
 *
 * - Cliente com soft delete há mais de 30 dias: PII pseudonimizada; endereços,
 *   locais, notas e fotos eliminados; financeiro preservado (5 anos).
 * - Auditoria: PII dos registros ligados ao cliente é apagada; logs com mais
 *   de 2 anos (5 anos para financeiro) são expurgados.
 * - Idempotente: rodar de novo não altera o que já foi tratado.
 */
const DAY_MS = 86_400_000;
export const CUSTOMER_RETENTION_DAYS = 30;
export const AUDIT_RETENTION_YEARS = 2;
export const AUDIT_FINANCE_RETENTION_YEARS = 5;
export const ANONYMIZED_NAME = "Cliente removido";
export const ANONYMIZED_PHONE = "+5500000000000";

export interface RetentionReport {
  anonymizedCustomers: string[];
  removedSites: number;
  clearedOrders: number;
  clearedQuotes: number;
  clearedAppointments: number;
  removedPhotos: string[];
  scrubbedAudit: number;
  purgedAudit: number;
}

const PII_KEYS = new Set([
  "name",
  "phone",
  "email",
  "document",
  "address",
  "notes",
  "internalNotes",
  "origin",
  "accessNotes",
  "originLabel",
  "destinationLabel",
  "approver",
  "approvedBy",
  "reason",
]);

function scrubValue(value: unknown): { value: unknown; changed: boolean } {
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const result = scrubValue(item);
      changed ||= result.changed;
      return result.value;
    });
    return { value: changed ? next : value, changed };
  }
  if (value && typeof value === "object") {
    let changed = false;
    const next: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (PII_KEYS.has(key)) {
        changed = true;
        continue;
      }
      const result = scrubValue(item);
      changed ||= result.changed;
      next[key] = result.value;
    }
    return { value: changed ? next : value, changed };
  }
  return { value, changed: false };
}

function yearsAgo(now: Date, years: number): number {
  const date = new Date(now);
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date.getTime();
}

function isFinanceAudit(action: string): boolean {
  return /^(payment|invoice|contract|expense)\./.test(action);
}

export function applyLgpdRetention(db: DatabaseShape, now: Date = new Date()): RetentionReport {
  const report: RetentionReport = {
    anonymizedCustomers: [],
    removedSites: 0,
    clearedOrders: 0,
    clearedQuotes: 0,
    clearedAppointments: 0,
    removedPhotos: [],
    scrubbedAudit: 0,
    purgedAudit: 0,
  };

  const cutoff = now.getTime() - CUSTOMER_RETENTION_DAYS * DAY_MS;
  const removedSiteIds = new Set<string>();
  const removedPhotoIds = new Set<string>();
  const touchedEntityIds = new Set<string>();
  const touchedTenants = new Set<string>();

  for (const customer of db.customers) {
    if (!customer.deletedAt) continue;
    if (new Date(customer.deletedAt).getTime() > cutoff) continue;
    if (customer.name === ANONYMIZED_NAME && customer.phone === ANONYMIZED_PHONE) continue;

    const tenantId = customer.tenantId;
    touchedTenants.add(tenantId);
    touchedEntityIds.add(customer.id);

    const orderIds = new Set(
      db.workOrders
        .filter((order) => order.tenantId === tenantId && order.customerId === customer.id)
        .map((order) => order.id),
    );
    const quoteIds = new Set(
      db.quotes
        .filter((quote) => quote.tenantId === tenantId && quote.customerId === customer.id)
        .map((quote) => quote.id),
    );
    for (const id of orderIds) touchedEntityIds.add(id);
    for (const id of quoteIds) touchedEntityIds.add(id);

    for (const site of db.sites) {
      if (site.tenantId === tenantId && site.customerId === customer.id) removedSiteIds.add(site.id);
    }
    const equipmentIds = new Set(
      db.equipment
        .filter((equipment) => equipment.tenantId === tenantId && equipment.customerId === customer.id)
        .map((equipment) => equipment.id),
    );
    for (const id of equipmentIds) touchedEntityIds.add(id);
    for (const order of db.workOrders) {
      if (!orderIds.has(order.id)) continue;
      const hadPii = Boolean(order.address || order.notes || order.internalNotes);
      order.address = undefined;
      order.notes = undefined;
      order.internalNotes = undefined;
      if (hadPii) report.clearedOrders += 1;
    }
    for (const quote of db.quotes) {
      if (!quoteIds.has(quote.id)) continue;
      const hadPii = Boolean(quote.notes || quote.travel);
      quote.notes = undefined;
      quote.travel = undefined;
      if (hadPii) report.clearedQuotes += 1;
    }
    for (const appointment of db.appointments) {
      if (appointment.tenantId !== tenantId || !orderIds.has(appointment.workOrderId)) continue;
      if (appointment.notes) {
        appointment.notes = undefined;
        report.clearedAppointments += 1;
      }
      touchedEntityIds.add(appointment.id);
    }
    for (const payment of db.payments) {
      if (payment.tenantId === tenantId && orderIds.has(payment.workOrderId)) {
        touchedEntityIds.add(payment.id);
      }
    }
    for (const photo of db.photos) {
      if (photo.tenantId !== tenantId) continue;
      const linked =
        (photo.workOrderId && orderIds.has(photo.workOrderId)) ||
        (photo.quoteId && quoteIds.has(photo.quoteId)) ||
        (photo.equipmentId && equipmentIds.has(photo.equipmentId));
      if (!linked) continue;
      removedPhotoIds.add(photo.id);
      report.removedPhotos.push(photo.key);
      touchedEntityIds.add(photo.id);
    }

    customer.name = ANONYMIZED_NAME;
    customer.phone = ANONYMIZED_PHONE;
    customer.email = undefined;
    customer.document = undefined;
    customer.address = undefined;
    customer.notes = undefined;
    customer.origin = undefined;
    customer.consent = { granted: false };
    customer.updatedAt = now.toISOString();
    report.anonymizedCustomers.push(customer.id);

    db.auditLogs.push({
      id: `lgpd_${customer.id}_${now.getTime()}`,
      tenantId,
      actorId: customer.createdBy,
      action: "customer.anonymized",
      entity: "Customer",
      entityId: customer.id,
      after: { customerId: customer.id, retentionDays: CUSTOMER_RETENTION_DAYS },
      createdAt: now.toISOString(),
    });
  }

  if (removedSiteIds.size > 0) {
    db.sites = db.sites.filter((site) => !removedSiteIds.has(site.id));
    report.removedSites = removedSiteIds.size;
  }
  if (removedPhotoIds.size > 0) {
    db.photos = db.photos.filter((photo) => !removedPhotoIds.has(photo.id));
  }

  // Auditoria: tira PII dos registros ligados aos clientes anonimizados.
  for (const log of db.auditLogs) {
    if (!touchedTenants.has(log.tenantId) || !touchedEntityIds.has(log.entityId)) continue;
    if (log.before === undefined && log.after === undefined) continue;
    const before = log.before === undefined ? undefined : scrubValue(log.before);
    const after = log.after === undefined ? undefined : scrubValue(log.after);
    if (before?.changed || after?.changed) {
      log.before = before?.value;
      log.after = after?.value;
      report.scrubbedAudit += 1;
    }
  }

  // Expurgo de auditoria por prazo: 2 anos (5 se financeiro).
  const auditCutoff = yearsAgo(now, AUDIT_RETENTION_YEARS);
  const financeCutoff = yearsAgo(now, AUDIT_FINANCE_RETENTION_YEARS);
  const kept = db.auditLogs.filter((log) => {
    const cutoffAt = isFinanceAudit(log.action) ? financeCutoff : auditCutoff;
    return new Date(log.createdAt).getTime() >= cutoffAt;
  });
  report.purgedAudit = db.auditLogs.length - kept.length;
  db.auditLogs = kept;

  return report;
}
