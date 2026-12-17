import type {
  Appointment,
  Customer,
  DatabaseShape,
  Payment,
  PhotoKind,
  Quote,
  Site,
  WorkOrder,
} from "@/domain/entities";

/**
 * Exportação LGPD do titular (cliente do tenant): dados cadastrais, locais,
 * orçamentos, ordens, pagamentos, agenda, metadados de foto e auditoria ligada
 * ao cliente. Nunca inclui token público de orçamento nem chave de storage.
 */
export interface CustomerExport {
  exportedAt: string;
  customer: Omit<Customer, "tenantId" | "createdBy">;
  sites: Array<Omit<Site, "tenantId">>;
  quotes: Array<Omit<Quote, "tenantId" | "publicToken">>;
  orders: Array<Omit<WorkOrder, "tenantId">>;
  payments: Array<Omit<Payment, "tenantId">>;
  appointments: Array<Omit<Appointment, "tenantId">>;
  photos: Array<{
    id: string;
    kind: PhotoKind;
    contentType: string;
    size: number;
    createdAt: string;
    workOrderId?: string;
    quoteId?: string;
  }>;
  audit: Array<{
    action: string;
    entity: string;
    entityId: string;
    actorId: string;
    createdAt: string;
    before?: unknown;
    after?: unknown;
  }>;
}

function omit<T extends object, K extends keyof T>(value: T, keys: K[]): Omit<T, K> {
  const copy = { ...value } as Record<string, unknown>;
  for (const key of keys) delete copy[key as string];
  return copy as Omit<T, K>;
}

export function buildCustomerExport(
  db: DatabaseShape,
  tenantId: string,
  customerId: string,
  now: Date = new Date(),
): CustomerExport | null {
  const customer = db.customers.find(
    (entry) => entry.tenantId === tenantId && entry.id === customerId,
  );
  if (!customer) return null;

  const sites = db.sites.filter(
    (site) => site.tenantId === tenantId && site.customerId === customerId && !site.deletedAt,
  );
  const rawQuotes = db.quotes.filter(
    (quote) => quote.tenantId === tenantId && quote.customerId === customerId,
  );
  const orders = db.workOrders.filter(
    (order) => order.tenantId === tenantId && order.customerId === customerId,
  );
  const quoteIds = new Set(rawQuotes.map((quote) => quote.id));
  const orderIds = new Set(orders.map((order) => order.id));

  const photos = db.photos
    .filter(
      (photo) =>
        photo.tenantId === tenantId &&
        ((photo.workOrderId && orderIds.has(photo.workOrderId)) ||
          (photo.quoteId && quoteIds.has(photo.quoteId))),
    )
    .map((photo) => ({
      id: photo.id,
      kind: photo.kind,
      contentType: photo.contentType,
      size: photo.size,
      createdAt: photo.createdAt,
      ...(photo.workOrderId ? { workOrderId: photo.workOrderId } : {}),
      ...(photo.quoteId ? { quoteId: photo.quoteId } : {}),
    }));

  const payments = db.payments.filter(
    (payment) => payment.tenantId === tenantId && orderIds.has(payment.workOrderId),
  );
  const appointments = db.appointments.filter(
    (appointment) => appointment.tenantId === tenantId && orderIds.has(appointment.workOrderId),
  );
  const audit = db.auditLogs
    .filter(
      (log) =>
        log.tenantId === tenantId &&
        (log.entityId === customer.id || orderIds.has(log.entityId) || quoteIds.has(log.entityId)),
    )
    .map((log) => ({
      action: log.action,
      entity: log.entity,
      entityId: log.entityId,
      actorId: log.actorId,
      createdAt: log.createdAt,
      ...(log.before ? { before: log.before } : {}),
      ...(log.after ? { after: log.after } : {}),
    }));

  return {
    exportedAt: now.toISOString(),
    customer: omit(customer, ["tenantId", "createdBy"]),
    sites: sites.map((site) => omit(site, ["tenantId"])),
    quotes: rawQuotes.map((quote) => omit(quote, ["tenantId", "publicToken"])),
    orders: orders.map((order) => omit(order, ["tenantId"])),
    payments: payments.map((payment) => omit(payment, ["tenantId"])),
    appointments: appointments.map((appointment) => omit(appointment, ["tenantId"])),
    photos,
    audit,
  };
}
