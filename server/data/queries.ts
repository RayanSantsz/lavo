import "server-only";
import type {
  Address,
  Appointment,
  ContractInvoice,
  Customer,
  DatabaseShape,
  Equipment,
  MaintenanceContract,
  MaintenanceVisit,
  MaintenanceVisitStatus,
  Payment,
  Photo,
  Plan,
  PlanCode,
  Quote,
  QuoteStatus,
  ServiceCatalogItem,
  ServiceLine,
  Site,
  StockItem,
  StockMovement,
  Subscription,
  Tenant,
  User,
  WorkOrder,
} from "@/domain/entities";
import {
  STAGE_CONFIG,
  computeMacroStatus,
  displayStatus,
  isActiveStatus,
  isOverdue,
  lineForServices,
  productionProgress,
  type WorkOrderDisplayStatus,
  type WorkOrderStage,
  type WorkOrderStatus,
} from "@/domain/work-order/status";
import { effectiveQuoteStatus } from "@/domain/quote";
import { SERVICE_CATEGORY_LABEL } from "@/domain/services";
import { contractMonthlyCents } from "@/domain/contracts";
import { PLANS, planFor } from "@/domain/plans";
import { readDbForTenant } from "@/server/db/store";
import { resolveQuoteTenantByToken } from "@/server/db/bootstrap";
import { buildPaymentOrderOptions } from "@/server/services/payment-orders";
import { buildCustomerExport, type CustomerExport } from "@/server/services/lgpd-export";
import { ROLE_LABEL } from "@/domain/permissions";
import { dateKey, monthKey } from "@/lib/format";
import { normalizeSearch } from "@/lib/text";
import { onlyDigits } from "@/lib/masks";

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}

function paginate<T>(items: T[], page = 1, perPage = 20): Paginated<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(Math.max(1, page), pageCount);
  return {
    items: items.slice((safePage - 1) * perPage, safePage * perPage),
    total,
    page: safePage,
    pageCount,
  };
}

function findCustomer(db: DatabaseShape, tenantId: string, customerId: string) {
  return db.customers.find((entry) => entry.tenantId === tenantId && entry.id === customerId);
}

function customerLabel(db: DatabaseShape, tenantId: string, customerId: string) {
  return findCustomer(db, tenantId, customerId)?.name ?? "Cliente removido";
}

export interface CustomerListItem {
  id: string;
  name: string;
  type: Customer["type"];
  phone: string;
  email?: string;
  city?: string;
  state?: string;
  district?: string;
  ordersCount: number;
  openOrders: number;
  lastOrderAt?: string;
  createdAt: string;
  consent: boolean;
}

/** Escopo opcional de leitura: quando `assigneeId` vem preenchido, só o que é
 *  atribuído a esse usuário (técnico com `orders:read:own`) é visível. */
export interface ReadScope {
  assigneeId?: string;
}

export async function listCustomers(
  tenantId: string,
  params: { q?: string; page?: number; type?: string } = {},
  scope: ReadScope = {},
): Promise<Paginated<CustomerListItem>> {
  return withDb(tenantId, (db) => {
  const term = normalizeSearch(params.q ?? "");
  const digits = onlyDigits(params.q ?? "");
  const visibleOrders = db.workOrders.filter(
    (order) => order.tenantId === tenantId && (!scope.assigneeId || order.assigneeId === scope.assigneeId),
  );
  const visibleCustomerIds = scope.assigneeId
    ? new Set(visibleOrders.map((order) => order.customerId))
    : null;

  const items = db.customers
    .filter((entry) => entry.tenantId === tenantId && !entry.deletedAt)
    .filter((entry) => !visibleCustomerIds || visibleCustomerIds.has(entry.id))
    .filter((entry) => (params.type === "PF" || params.type === "PJ" ? entry.type === params.type : true))
    .filter((entry) => {
      if (!term) return true;
      const haystack = normalizeSearch(
        `${entry.name} ${entry.email ?? ""} ${entry.address?.city ?? ""} ${entry.address?.district ?? ""}`,
      );
      return haystack.includes(term) || (digits.length > 0 && onlyDigits(entry.phone).includes(digits));
    })
    .map((entry) => {
      const orders = visibleOrders.filter((order) => order.customerId === entry.id);
      const lastOrder = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return {
        id: entry.id,
        name: entry.name,
        type: entry.type,
        phone: entry.phone,
        email: entry.email,
        city: entry.address?.city,
        state: entry.address?.state,
        district: entry.address?.district,
        ordersCount: orders.length,
        openOrders: orders.filter((order) => isActiveStatus(order.status)).length,
        lastOrderAt: lastOrder?.createdAt,
        createdAt: entry.createdAt,
        consent: entry.consent.granted,
      } satisfies CustomerListItem;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return paginate(items, params.page);
  });
}

/**
 * Todas as consultas passam por aqui para garantir inicialização e escopo.
 * O snapshot é passado explicitamente aos builders — nada de cache global, que
 * vazaria entre tenants quando a leitura passar a ser por tenant.
 */
export async function withDb<T>(tenantId: string, fn: (db: DatabaseShape) => T): Promise<T> {
  const db = await readDbForTenant(tenantId);
  return fn(db);
}

export interface CustomerDetail {
  customer: Customer;
  orders: WorkOrderListItem[];
  quotes: QuoteListItem[];
  photos: Photo[];
}

/** Exportação LGPD do titular, escopada ao tenant da sessão. */
export async function getCustomerExport(
  tenantId: string,
  customerId: string,
): Promise<CustomerExport | null> {
  return withDb(tenantId, (db) => buildCustomerExport(db, tenantId, customerId));
}

export async function getCustomerDetail(
  tenantId: string,
  customerId: string,
  scope: ReadScope = {},
): Promise<CustomerDetail | null> {
  return withDb(tenantId, (db) => {
    const customer = findCustomer(db, tenantId, customerId);
    if (!customer || customer.deletedAt) return null;
    const scoped = Boolean(scope.assigneeId);
    const visibleOrders = db.workOrders.filter(
      (order) =>
        order.tenantId === tenantId &&
        order.customerId === customerId &&
        (!scope.assigneeId || order.assigneeId === scope.assigneeId),
    );
    // Técnico só alcança cliente para o qual tem ao menos uma OS atribuída.
    if (scoped && visibleOrders.length === 0) return null;
    const orders = buildWorkOrderRows(db, visibleOrders, tenantId);
    const linkedQuoteIds = new Set(
      visibleOrders
        .filter((order) => order.status !== "cancelada")
        .map((order) => order.quoteId)
        .filter((value): value is string => Boolean(value)),
    );
    const visibleQuotes = db.quotes.filter(
      (quote) =>
        quote.tenantId === tenantId &&
        quote.customerId === customerId &&
        (!scoped || linkedQuoteIds.has(quote.id)),
    );
    const quotes = buildQuoteRows(db, visibleQuotes, tenantId);
    const visibleQuoteIds = new Set(visibleQuotes.map((quote) => quote.id));
    const photos = db.photos.filter(
      (photo) =>
        photo.tenantId === tenantId &&
        (photo.quoteId
          ? visibleQuoteIds.has(photo.quoteId)
          : scoped && Boolean(photo.workOrderId && visibleOrders.some((order) => order.id === photo.workOrderId))),
    );
    return { customer, orders, quotes, photos };
  });
}

export interface QuoteListItem {
  id: string;
  number: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  status: QuoteStatus;
  totalCents: number;
  validUntil: string;
  createdAt: string;
  itemsCount: number;
  workOrderId?: string;
}

export function buildQuoteRows(
  db: DatabaseShape,
  quotes: Quote[],
  tenantId: string,
): QuoteListItem[] {
  return [...quotes]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((quote) => {
      const customer = findCustomer(db, tenantId, quote.customerId);
      const order = db.workOrders.find(
        (entry) => entry.tenantId === tenantId && entry.quoteId === quote.id && entry.status !== "cancelada",
      );
      return {
        id: quote.id,
        number: quote.number,
        customerId: quote.customerId,
        customerName: customer?.name ?? "Cliente removido",
        customerPhone: customer?.phone ?? "",
        status: effectiveQuoteStatus(quote),
        totalCents: quote.totalCents,
        validUntil: quote.validUntil,
        createdAt: quote.createdAt,
        itemsCount: quote.items.length,
        workOrderId: order?.id,
      } satisfies QuoteListItem;
    });
}

export async function listQuotes(
  tenantId: string,
  params: { q?: string; page?: number; status?: string } = {},
  scope: ReadScope = {},
): Promise<Paginated<QuoteListItem>> {
  return withDb(tenantId, (db) => {
    const term = normalizeSearch(params.q ?? "");
    const assignedQuoteIds = scope.assigneeId
      ? new Set(
          db.workOrders
            .filter(
              (order) =>
                order.tenantId === tenantId &&
                order.assigneeId === scope.assigneeId &&
                order.status !== "cancelada" &&
                Boolean(order.quoteId),
            )
            .map((order) => order.quoteId as string),
        )
      : null;
    const rows = buildQuoteRows(
      db,
      db.quotes.filter(
        (quote) =>
          quote.tenantId === tenantId && (!assignedQuoteIds || assignedQuoteIds.has(quote.id)),
      ),
      tenantId,
    ).filter((row) => {
      const matchesTerm =
        !term ||
        normalizeSearch(row.customerName).includes(term) ||
        String(row.number).includes(term) ||
        (onlyDigits(term).length > 0 && onlyDigits(row.customerPhone).includes(onlyDigits(term)));
      const matchesStatus =
        !params.status || params.status === "todos" ? true : row.status === params.status;
      return matchesTerm && matchesStatus;
    });
    return paginate(rows, params.page);
  });
}

export interface QuoteDetail {
  quote: Quote;
  customer: Customer;
  workOrderId?: string;
  photos: Photo[];
}

export async function getQuoteDetail(
  tenantId: string,
  quoteId: string,
  scope: ReadScope = {},
): Promise<QuoteDetail | null> {
  return withDb(tenantId, (db) => {
    const quote = db.quotes.find((entry) => entry.tenantId === tenantId && entry.id === quoteId);
    if (!quote) return null;
    const customer = findCustomer(db, tenantId, quote.customerId);
    if (!customer) return null;
    const order = db.workOrders.find(
      (entry) =>
        entry.tenantId === tenantId &&
        entry.quoteId === quote.id &&
        entry.status !== "cancelada" &&
        (!scope.assigneeId || entry.assigneeId === scope.assigneeId),
    );
    if (scope.assigneeId && !order) return null;
    return {
      quote,
      customer,
      workOrderId: order?.id,
      photos: db.photos.filter((photo) => photo.tenantId === tenantId && photo.quoteId === quote.id),
    };
  });
}

export async function getQuoteByToken(token: string) {
  const tenantId = await resolveQuoteTenantByToken(token);
  if (!tenantId) return null;
  return withDb(tenantId, (db) => {
    const quote = db.quotes.find((entry) => entry.publicToken === token);
    if (!quote) return null;
    const customer = db.customers.find((entry) => entry.id === quote.customerId && entry.tenantId === quote.tenantId);
    const tenant = db.tenants.find((entry) => entry.id === quote.tenantId);
    if (!customer || !tenant) return null;
    return { quote, customer, tenant };
  });
}

export interface WorkOrderListItem {
  id: string;
  number: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  status: WorkOrderStatus;
  displayStatus: WorkOrderDisplayStatus;
  totalCents: number;
  deadline: string;
  scheduledAt?: string;
  createdAt: string;
  pieces: string[];
  piecesLabel: string;
  assigneeName?: string;
  paymentState: "pago" | "parcial" | "pendente";
  district?: string;
  city?: string;
  address?: Address;
  progress: number;
  currentStage: WorkOrderStage;
  quoteId?: string;
}

export function buildWorkOrderRows(db: DatabaseShape, orders: WorkOrder[], tenantId: string): WorkOrderListItem[] {
  return [...orders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((order) => {
      const customer = findCustomer(db, tenantId, order.customerId);
      const payments = db.payments.filter((entry) => entry.tenantId === tenantId && entry.workOrderId === order.id);
      const paidCents = payments.filter((entry) => entry.status === "pago").reduce((sum, entry) => sum + entry.amountCents, 0);
      const stages = order.items.map((item) => item.stage);
      const isAc = order.items.some((item) => lineForServices(item.services, item.line) === "climatizacao");
      const currentStage = isAc
        ? order.items
            .map((item) => ({
              stage: item.stage,
              index: ["recebido", "diagnostico", "execucao", "teste", "entrega"].indexOf(item.stage),
            }))
            .sort((a, b) => a.index - b.index)[0]?.stage ?? "recebido"
        : ((["recebido", "higienizacao", "reforma", "secagem", "entrega"] as const).find((stage) =>
            stages.includes(stage),
          ) ?? "recebido");
      return {
        id: order.id,
        number: order.number,
        customerId: order.customerId,
        customerName: customer?.name ?? "Cliente removido",
        customerPhone: customer?.phone ?? "",
        status: order.status,
        displayStatus: displayStatus(order.status, order.deadline),
        totalCents: order.totalCents,
        deadline: order.deadline,
        scheduledAt: order.scheduledAt,
        createdAt: order.createdAt,
        pieces: order.items.map((entry) => entry.piece),
        piecesLabel: order.items.map((entry) => entry.piece).join(" · "),
        assigneeName: db.users.find((entry) => entry.id === order.assigneeId)?.name,
        paymentState: paidCents >= order.totalCents && order.totalCents > 0 ? "pago" : paidCents > 0 ? "parcial" : "pendente",
        district: order.address?.district ?? customer?.address?.district,
        city: order.address?.city ?? customer?.address?.city,
        address: order.address ?? customer?.address,
        progress: productionProgress(order.items),
        currentStage,
      } satisfies WorkOrderListItem;
    });
}

export async function listWorkOrders(
  tenantId: string,
  params: { q?: string; page?: number; status?: string; assigneeId?: string } = {},
): Promise<Paginated<WorkOrderListItem>> {
  return withDb(tenantId, (db) => {
    const term = normalizeSearch(params.q ?? "");
    const rows = buildWorkOrderRows(
      db,
      db.workOrders.filter(
        (order) =>
          order.tenantId === tenantId &&
          (!params.assigneeId || order.assigneeId === params.assigneeId),
      ),
      tenantId,
    )
      .filter((row) => {
        const matchesTerm =
          !term ||
          normalizeSearch(row.customerName).includes(term) ||
          String(row.number).includes(term) ||
          normalizeSearch(row.piecesLabel).includes(term) ||
          (onlyDigits(term).length > 0 && onlyDigits(row.customerPhone).includes(onlyDigits(term)));
        const matchesStatus =
          !params.status || params.status === "todos"
            ? true
            : params.status === "atrasada"
              ? row.displayStatus === "atrasada"
              : row.status === params.status;
        return matchesTerm && matchesStatus;
      })
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
    return paginate(rows, params.page, 24);
  });
}

export async function listWorkOrdersForBoard(
  tenantId: string,
  params: { q?: string; assigneeId?: string } = {},
) {
  const result = await listWorkOrders(tenantId, {
    q: params.q,
    page: 1,
    assigneeId: params.assigneeId,
  });
  const columns: Array<{ status: WorkOrderStatus; items: WorkOrderListItem[] }> = [
    { status: "aprovada", items: [] },
    { status: "em_lavagem", items: [] },
    { status: "em_reforma", items: [] },
    { status: "em_manutencao", items: [] },
    { status: "pronta", items: [] },
  ];
  for (const item of result.items) {
    const column = columns.find((entry) => entry.status === item.status);
    column?.items.push(item);
  }
  return columns;
}

export interface WorkOrderDetail {
  order: WorkOrder;
  customer: Customer;
  quote?: Quote;
  photos: Photo[];
  payments: Payment[];
  appointments: Appointment[];
  assignee?: User;
  equipment: Equipment[];
  audit: Array<{ id: string; action: string; createdAt: string; actorName: string }>;
  display: WorkOrderDisplayStatus;
}

export async function getWorkOrderDetail(
  tenantId: string,
  id: string,
  scope: ReadScope = {},
): Promise<WorkOrderDetail | null> {
  return withDb(tenantId, (db) => {
    const order = db.workOrders.find(
      (entry) =>
        entry.tenantId === tenantId &&
        entry.id === id &&
        (!scope.assigneeId || entry.assigneeId === scope.assigneeId),
    );
    if (!order) return null;
    const customer = findCustomer(db, tenantId, order.customerId);
    if (!customer) return null;
    const quote = order.quoteId
      ? db.quotes.find((entry) => entry.tenantId === tenantId && entry.id === order.quoteId)
      : undefined;
    return {
      order,
      customer,
      quote,
      photos: db.photos.filter((photo) => photo.tenantId === tenantId && photo.workOrderId === order.id),
      payments: db.payments.filter((payment) => payment.tenantId === tenantId && payment.workOrderId === order.id),
      appointments: db.appointments
        .filter((entry) => entry.tenantId === tenantId && entry.workOrderId === order.id)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      assignee: db.users.find((user) => user.id === order.assigneeId),
      equipment: db.equipment.filter(
        (unit) =>
          unit.tenantId === tenantId &&
          order.items.some((item) => item.equipmentId === unit.id),
      ),
      audit: db.auditLogs
        .filter((log) => log.tenantId === tenantId && log.entityId === order.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 8)
        .map((log) => ({
          id: log.id,
          action: log.action,
          createdAt: log.createdAt,
          actorName: db.users.find((user) => user.id === log.actorId)?.name ?? "Sistema",
        })),
      display: displayStatus(order.status, order.deadline),
    };
  });
}

export interface ScheduleItem {
  id: string;
  type: Appointment["type"];
  startsAt: string;
  endsAt: string;
  workOrderId: string;
  orderNumber: number;
  customerName: string;
  customerPhone: string;
  status: WorkOrderStatus;
  displayStatus: WorkOrderDisplayStatus;
  district?: string;
  city?: string;
  address?: Address;
  assigneeId?: string;
  assigneeName?: string;
  notes?: string;
  conflict: boolean;
  piecesLabel: string;
  serviceLabel: string;
}

export function buildScheduleItems(db: DatabaseShape, items: Appointment[], tenantId: string): ScheduleItem[] {
  const rows: ScheduleItem[] = items.map((appointment) => {
    const order = db.workOrders.find((entry) => entry.tenantId === tenantId && entry.id === appointment.workOrderId);
    const customer = order ? findCustomer(db, tenantId, order.customerId) : undefined;
    return {
      id: appointment.id,
      type: appointment.type,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      workOrderId: appointment.workOrderId,
      orderNumber: order?.number ?? 0,
      customerName: customer?.name ?? "Cliente removido",
      customerPhone: customer?.phone ?? "",
      status: order?.status ?? "aprovada",
      displayStatus: order ? displayStatus(order.status, order.deadline) : "aprovada",
      district: order?.address?.district ?? customer?.address?.district,
      city: order?.address?.city ?? customer?.address?.city,
      address: order?.address ?? customer?.address,
      assigneeId: appointment.assigneeId,
      assigneeName: db.users.find((entry) => entry.id === appointment.assigneeId)?.name,
      notes: appointment.notes,
      conflict: false,
      piecesLabel: order?.items.map((orderItem) => orderItem.piece).join(" · ") ?? "Serviço",
      serviceLabel:
        order?.items
          .flatMap((orderItem) => orderItem.services)
          .filter((service, index, list) => list.indexOf(service) === index)
          .map((service) => SERVICE_CATEGORY_LABEL[service as keyof typeof SERVICE_CATEGORY_LABEL] ?? "Serviço")
          .join(" e ") ?? "Serviço",
    } satisfies ScheduleItem;
  });

  // Conflito = dois compromissos do mesmo responsável com horários sobrepostos.
  for (const row of rows) {
    row.conflict = rows.some(
      (other) =>
        other.id !== row.id &&
        other.assigneeId === row.assigneeId &&
        other.assigneeId !== undefined &&
        new Date(other.startsAt) < new Date(row.endsAt) &&
        new Date(other.endsAt) > new Date(row.startsAt),
    );
  }

  return rows.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export async function listSchedule(
  tenantId: string,
  range: { from: Date; to: Date; assigneeId?: string },
): Promise<ScheduleItem[]> {
  return withDb(tenantId, (db) => {
    const from = range.from.getTime();
    const to = range.to.getTime();
    return buildScheduleItems(
      db,
      db.appointments.filter((appointment) => {
        if (appointment.tenantId !== tenantId) return false;
        const time = new Date(appointment.startsAt).getTime();
        if (time < from || time > to) return false;
        if (range.assigneeId && appointment.assigneeId !== range.assigneeId) return false;
        return true;
      }),
      tenantId,
    );
  });
}

export interface DeliveryItem extends ScheduleItem {
  paymentState: "pago" | "parcial" | "pendente";
  totalCents: number;
}

export async function listDeliveries(
  tenantId: string,
  day = new Date(),
  scope: ReadScope = {},
) {
  return withDb(tenantId, (db) => {
    const key = dateKey(day);
    const appointments = db.appointments.filter(
      (entry) =>
        entry.tenantId === tenantId &&
        entry.type === "entrega" &&
        dateKey(entry.startsAt) === key &&
        (!scope.assigneeId || entry.assigneeId === scope.assigneeId),
    );
    const scheduled = buildScheduleItems(db, appointments, tenantId).map((item) => {
      const order = db.workOrders.find((entry) => entry.id === item.workOrderId);
      const paid = db.payments
        .filter((entry) => entry.workOrderId === item.workOrderId && entry.status === "pago")
        .reduce((sum, entry) => sum + entry.amountCents, 0);
      return {
        ...item,
        totalCents: order?.totalCents ?? 0,
        paymentState: (paid >= (order?.totalCents ?? 0) && (order?.totalCents ?? 0) > 0
          ? "pago"
          : paid > 0
            ? "parcial"
            : "pendente") as DeliveryItem["paymentState"],
      } satisfies DeliveryItem;
    });

    const readyWithoutSchedule = buildWorkOrderRows(
      db,
      db.workOrders.filter(
        (order) =>
          order.tenantId === tenantId &&
          order.status === "pronta" &&
          (!scope.assigneeId || order.assigneeId === scope.assigneeId),
      ),
      tenantId,
    )
      .filter((order) => !appointments.some((appointment) => appointment.workOrderId === order.id))
      .map((order) => {
        const source = db.workOrders.find(
          (entry) => entry.tenantId === tenantId && entry.id === order.id,
        );
        return {
        id: `unscheduled-${order.id}`,
        type: "entrega" as const,
        startsAt: order.deadline,
        endsAt: order.deadline,
        workOrderId: order.id,
        orderNumber: order.number,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        status: order.status,
        displayStatus: order.displayStatus,
        district: order.district,
        city: order.city,
        address: order.address,
        assigneeId: source?.assigneeId,
        assigneeName: order.assigneeName,
        notes: "Entrega ainda sem horário definido",
        conflict: false,
        totalCents: order.totalCents,
        paymentState: order.paymentState,
        };
      });

    return { scheduled, readyWithoutSchedule, dateKey: key };
  });
}

export interface DashboardData {
  monthRevenueCents: number;
  lastMonthRevenueCents: number;
  openOrders: number;
  overdueOrders: number;
  deliveriesToday: number;
  receivableCents: number;
  todayServices: ScheduleItem[];
  recentOrders: WorkOrderListItem[];
  revenueByMonth: Array<{ key: string; label: string; valueCents: number }>;
  statusCounts: Record<WorkOrderStatus, number>;
  lowStock: StockItem[];
  pendingQuotes: number;
  overduePayments: number;
  segments: ServiceLine[];
  customersCount: number;
  equipmentCount: number;
  activeContracts: number;
  contractMrrCents: number;
  preventivesDue: number;
  preventivesOverdue: number;
  upcomingMaintenance: UpcomingMaintenance[];
  weekCounts: Array<{ label: string; value: number; today: boolean }>;
  lastUpdatedAt: string;
}

function monthLabel(key: string) {
  const [year, month] = key.split("-");
  const label = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(
    new Date(Number(year), Number(month) - 1, 1),
  );
  return label.replace(".", "");
}

function lastMonths(count: number) {
  const now = new Date();
  return Array.from({ length: count }).map((_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (count - 1 - index), 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  });
}

export async function getDashboard(tenantId: string, scope: ReadScope = {}): Promise<DashboardData> {
  return withDb(tenantId, (db) => {
    const now = new Date();
    const currentKey = monthKey(now);
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const previousKey = monthKey(previous);
    const orders = db.workOrders.filter(
      (order) => order.tenantId === tenantId && (!scope.assigneeId || order.assigneeId === scope.assigneeId),
    );
    const orderIds = new Set(orders.map((order) => order.id));
    const payments = db.payments.filter(
      (payment) =>
        payment.tenantId === tenantId && (!scope.assigneeId || orderIds.has(payment.workOrderId)),
    );
    const paid = payments.filter((payment) => payment.status === "pago" && payment.paidAt);

    const monthRevenueCents = paid
      .filter((payment) => monthKey(payment.paidAt!) === currentKey)
      .reduce((sum, payment) => sum + payment.amountCents, 0);
    const lastMonthRevenueCents = paid
      .filter((payment) => monthKey(payment.paidAt!) === previousKey)
      .reduce((sum, payment) => sum + payment.amountCents, 0);

    const todayAppointments = db.appointments.filter(
      (appointment) =>
        appointment.tenantId === tenantId &&
        dateKey(appointment.startsAt) === dateKey(now) &&
        (!scope.assigneeId || appointment.assigneeId === scope.assigneeId),
    );

    const activeContracts = db.maintenanceContracts.filter(
      (contract) => contract.tenantId === tenantId && contract.status === "ativa" && !contract.deletedAt,
    );
    const equipmentCount = db.equipment.filter(
      (entry) => entry.tenantId === tenantId && !entry.deletedAt && entry.status !== "inativo",
    ).length;
    const contractMrrCents = activeContracts.reduce(
      (sum, contract) => sum + (contract.billingMode === "mensal" ? (contract.monthlyValueCents ?? 0) : 0),
      0,
    );
    const upcomingMaintenance = db.maintenanceVisits
      .filter(
        (visit) =>
          visit.tenantId === tenantId &&
          (visit.status === "prevista" || visit.status === "agendada" || visit.status === "atrasada") &&
          new Date(visit.dueDate).getTime() <= now.getTime() + 30 * 86_400_000,
      )
      .map((visit) => {
        const contract = db.maintenanceContracts.find((entry) => entry.id === visit.contractId);
        const customer = contract ? findCustomer(db, tenantId, contract.customerId) : undefined;
        const site = contract
          ? db.sites.find((entry) => entry.tenantId === tenantId && entry.id === contract.siteId)
          : undefined;
        const equipmentCount = contract
          ? db.maintenanceContractEquipment.filter(
              (link) => link.tenantId === tenantId && link.contractId === contract.id,
            ).length
          : 0;
        return {
          id: visit.id,
          contractId: visit.contractId,
          contractCode: contract?.code ?? "CT",
          customerName: customer?.name ?? "Cliente removido",
          siteLabel: site?.label ?? "Local principal",
          dueDate: visit.dueDate,
          status: visit.status,
          equipmentCount,
          orderId: visit.workOrderId,
        } satisfies UpcomingMaintenance;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const preventivesOverdue = upcomingMaintenance.filter(
      (visit) => new Date(visit.dueDate).getTime() < now.getTime(),
    ).length;

    const statusCounts: Record<WorkOrderStatus, number> = {
      orcada: 0,
      aprovada: 0,
      em_lavagem: 0,
      em_reforma: 0,
      em_manutencao: 0,
      pronta: 0,
      entregue: 0,
      cancelada: 0,
    };
    for (const order of orders) statusCounts[order.status] += 1;

    return {
      monthRevenueCents,
      lastMonthRevenueCents,
      openOrders: orders.filter((order) => isActiveStatus(order.status)).length,
      overdueOrders: orders.filter((order) => isOverdue(order.deadline, order.status, now)).length,
      deliveriesToday: todayAppointments.filter((appointment) => appointment.type === "entrega").length,
      receivableCents: payments
        .filter((payment) => payment.status === "pendente")
        .reduce((sum, payment) => sum + payment.amountCents, 0),
      todayServices: buildScheduleItems(
        db,
        todayAppointments.filter((appointment) => appointment.type !== "entrega"),
        tenantId,
      ),
      recentOrders: buildWorkOrderRows(
        db,
        [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6),
        tenantId,
      ),
      revenueByMonth: lastMonths(6).map((key) => ({
        key,
        label: monthLabel(key),
        valueCents: paid
          .filter((payment) => monthKey(payment.paidAt!) === key)
          .reduce((sum, payment) => sum + payment.amountCents, 0),
      })),
      statusCounts,
      lowStock: db.stockItems
        .filter((item) => item.tenantId === tenantId && item.balance <= item.minimum)
        .sort((a, b) => a.balance / a.minimum - b.balance / b.minimum),
      pendingQuotes: db.quotes.filter(
        (quote) =>
          quote.tenantId === tenantId &&
          (quote.status === "enviado" || quote.status === "rascunho") &&
          effectiveQuoteStatus(quote) !== "expirado" &&
          (!scope.assigneeId || orders.some((order) => order.quoteId === quote.id)),
      ).length,
      overduePayments: payments.filter(
        (payment) =>
          payment.status === "pendente" && new Date(payment.dueDate).getTime() < now.getTime(),
      ).length,
      segments: db.tenants.find((tenant) => tenant.id === tenantId)?.segments ?? ["estofados"],
      customersCount: scope.assigneeId
        ? new Set(orders.map((order) => order.customerId)).size
        : db.customers.filter(
            (customer) => customer.tenantId === tenantId && !customer.deletedAt,
          ).length,
      equipmentCount,
      activeContracts: activeContracts.length,
      contractMrrCents,
      preventivesDue: upcomingMaintenance.length - preventivesOverdue,
      preventivesOverdue,
      upcomingMaintenance,
      weekCounts: (() => {
        const short = new Intl.DateTimeFormat("en-US", {
          weekday: "short",
          timeZone: "America/Sao_Paulo",
        }).format(now);
        const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(short);
        const labels = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
        const todayKey = dateKey(now);
        const start = new Date(now.getTime() - Math.max(0, weekday) * 86_400_000);
        return labels.map((label, index) => {
          const day = new Date(start.getTime() + index * 86_400_000);
          const key = dateKey(day);
          return {
            label,
            value: db.appointments.filter(
              (appointment) =>
                appointment.tenantId === tenantId &&
                dateKey(appointment.startsAt) === key &&
                (!scope.assigneeId || appointment.assigneeId === scope.assigneeId),
            ).length,
            today: key === todayKey,
          };
        });
      })(),
      lastUpdatedAt: now.toISOString(),
    };
  });
}

export interface PaymentRow {
  id: string;
  workOrderId: string;
  orderNumber: number;
  customerName: string;
  customerPhone: string;
  amountCents: number;
  method: Payment["method"];
  status: Payment["status"];
  dueDate: string;
  paidAt?: string;
}

export async function getFinance(tenantId: string) {
  return withDb(tenantId, (db) => {
    const now = new Date();
    const payments = db.payments.filter((payment) => payment.tenantId === tenantId);
    const paymentOrders = buildPaymentOrderOptions(db, tenantId, payments);
    const rows: PaymentRow[] = payments
      .map((payment) => {
        const order = db.workOrders.find((entry) => entry.id === payment.workOrderId);
        return {
          id: payment.id,
          workOrderId: payment.workOrderId,
          orderNumber: order?.number ?? 0,
          customerName: order ? customerLabel(db, tenantId, order.customerId) : "Cliente removido",
          customerPhone: order
            ? (findCustomer(db, tenantId, order.customerId)?.phone ?? "")
            : "",
          amountCents: payment.amountCents,
          method: payment.method,
          status: payment.status,
          dueDate: payment.dueDate,
          paidAt: payment.paidAt,
        } satisfies PaymentRow;
      })
      .sort((a, b) => (b.paidAt ?? b.dueDate).localeCompare(a.paidAt ?? a.dueDate));

    const monthKeyNow = monthKey(now);
    const paidThisMonth = rows.filter(
      (row) => row.status === "pago" && row.paidAt && monthKey(row.paidAt) === monthKeyNow,
    );
    const receivable = rows.filter((row) => row.status === "pendente");
    const months = lastMonths(6).map((key) => ({
      key,
      label: monthLabel(key),
      valueCents: rows
        .filter((row) => row.status === "pago" && row.paidAt && monthKey(row.paidAt) === key)
        .reduce((sum, row) => sum + row.amountCents, 0),
    }));

    const byMethod = (["pix", "cartao", "dinheiro", "boleto"] as const).map((method) => ({
      method,
      valueCents: paidThisMonth.filter((row) => row.method === method).reduce((sum, row) => sum + row.amountCents, 0),
    }));

    const expensesThisMonth = (db.expenses ?? []).filter(
      (expense) =>
        expense.tenantId === tenantId &&
        expense.status === "pago" &&
        expense.paidAt &&
        monthKey(expense.paidAt) === monthKeyNow,
    );
    const receivedThisMonthCents = paidThisMonth.reduce((sum, row) => sum + row.amountCents, 0);
    const expensesThisMonthCents = expensesThisMonth.reduce((sum, expense) => sum + expense.amountCents, 0);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const weekly = Array.from({ length: 5 }).map((_, index) => {
      const startDay = index * 7 + 1;
      const endDay = index === 4 ? daysInMonth : Math.min(daysInMonth, startDay + 6);
      const inRange = (value: string | undefined) => {
        if (!value) return false;
        const day = Number(dateKey(value).slice(8, 10));
        return day >= startDay && day <= endDay;
      };
      return {
        label: `Semana ${index + 1}`,
        range: `${String(startDay).padStart(2, "0")}–${String(endDay).padStart(2, "0")}`,
        revenueCents: paidThisMonth.filter((row) => inRange(row.paidAt)).reduce((sum, row) => sum + row.amountCents, 0),
        expenseCents: expensesThisMonth.filter((expense) => inRange(expense.paidAt)).reduce((sum, expense) => sum + expense.amountCents, 0),
      };
    });

    const contractRows = db.contractInvoices
      .filter((invoice) => invoice.tenantId === tenantId)
      .map((invoice) => {
        const contract = db.maintenanceContracts.find((entry) => entry.id === invoice.contractId);
        const customer = contract ? findCustomer(db, tenantId, contract.customerId) : undefined;
        return {
          id: invoice.id,
          contractId: invoice.contractId,
          contractCode: contract?.code ?? "CT",
          customerName: customer?.name ?? "Cliente removido",
          periodKey: invoice.periodKey,
          amountCents: invoice.amountCents,
          dueDate: invoice.dueDate,
          status: invoice.status,
          paidAt: invoice.paidAt,
        };
      })
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
    const activeContracts = db.maintenanceContracts.filter(
      (contract) => contract.tenantId === tenantId && contract.status === "ativa" && !contract.deletedAt,
    );
    const contractMrrCents = activeContracts.reduce(
      (sum, contract) =>
        sum +
        contractMonthlyCents({
          billingMode: contract.billingMode,
          monthlyValueCents: contract.monthlyValueCents,
          perVisitValueCents: contract.perVisitValueCents,
          frequency: contract.frequency,
        }),
      0,
    );
    const contractReceivableCents = contractRows
      .filter((invoice) => invoice.status !== "paga")
      .reduce((sum, invoice) => sum + invoice.amountCents, 0);

    return {
      receivedThisMonthCents,
      receivableCents: receivable.reduce((sum, row) => sum + row.amountCents, 0),
      contractMrrCents,
      contractReceivableCents,
      contractInvoices: contractRows,
      expensesThisMonthCents,
      marginPercent:
        receivedThisMonthCents > 0
          ? Math.round(((receivedThisMonthCents - expensesThisMonthCents) / receivedThisMonthCents) * 100)
          : 0,
      expenses: expensesThisMonth,
      weekly,
      overdueReceivableCents: receivable
        .filter((row) => new Date(row.dueDate).getTime() < now.getTime())
        .reduce((sum, row) => sum + row.amountCents, 0),
      ticketAverageCents:
        paidThisMonth.length > 0
          ? Math.round(paidThisMonth.reduce((sum, row) => sum + row.amountCents, 0) / paidThisMonth.length)
          : 0,
      payments: rows,
      paymentOrders,
      monthly: months,
      byMethod,
    };
  });
}

export async function getReports(tenantId: string) {
  return withDb(tenantId, (db) => {
    const orders = db.workOrders.filter((order) => order.tenantId === tenantId);
    const payments = db.payments.filter((payment) => payment.tenantId === tenantId && payment.status === "pago");
    const delivered = orders.filter((order) => order.deliveredAt);

    const totalRevenue = payments.reduce((sum, payment) => sum + payment.amountCents, 0);
    const ticketAverage = delivered.length
      ? Math.round(delivered.reduce((sum, order) => sum + order.totalCents, 0) / delivered.length)
      : 0;

    const durations: number[] = [];
    for (const order of delivered) {
      if (!order.deliveredAt) continue;
      durations.push(
        (new Date(order.deliveredAt).getTime() - new Date(order.createdAt).getTime()) / 3_600_000,
      );
    }

    const stageTotals = new Map<WorkOrderStage, { hours: number; count: number }>();
    for (const order of orders) {
      for (const orderItem of order.items) {
        for (let index = 1; index < orderItem.stageHistory.length; index += 1) {
          const current = orderItem.stageHistory[index]!;
          const previous = orderItem.stageHistory[index - 1]!;
          const hours = (new Date(current.at).getTime() - new Date(previous.at).getTime()) / 3_600_000;
          const entry = stageTotals.get(current.stage) ?? { hours: 0, count: 0 };
          entry.hours += Math.max(hours, 0);
          entry.count += 1;
          stageTotals.set(current.stage, entry);
        }
      }
    }

    const serviceTotals = new Map<string, { count: number; revenueCents: number }>();
    for (const order of orders) {
      for (const item of order.items) {
        for (const service of item.services) {
          const label =
            SERVICE_CATEGORY_LABEL[service as keyof typeof SERVICE_CATEGORY_LABEL] ?? "Outros";
          const entry = serviceTotals.get(label) ?? { count: 0, revenueCents: 0 };
          entry.count += 1;
          entry.revenueCents += Math.round(item.priceCents / item.services.length);
          serviceTotals.set(label, entry);
        }
      }
    }

    const quotes = db.quotes.filter((quote) => quote.tenantId === tenantId);
    const approvedQuotes = quotes.filter((quote) => quote.status === "aprovado").length;
    const sentQuotes = quotes.filter((quote) => quote.status === "aprovado" || quote.status === "enviado" || quote.status === "recusado");

    return {
      totalRevenueCents: totalRevenue,
      ticketAverageCents: ticketAverage,
      averageProductionHours: durations.length
        ? Math.round((durations.reduce((sum, value) => sum + value, 0) / durations.length) * 10) / 10
        : 0,
      averageStageHours: (["higienizacao", "reforma", "secagem", "diagnostico", "execucao", "teste"] as const).map((stage) => {
        const entry = stageTotals.get(stage);
        return {
          stage,
          label: STAGE_CONFIG[stage].label,
          hours: entry && entry.count ? Math.round((entry.hours / entry.count) * 10) / 10 : 0,
        };
      }),
      topServices: [...serviceTotals.entries()]
        .map(([name, values]) => ({ name, ...values }))
        .sort((a, b) => b.revenueCents - a.revenueCents),
      quoteConversion: sentQuotes.length ? Math.round((approvedQuotes / sentQuotes.length) * 100) : 0,
      monthly: lastMonths(6).map((key) => ({
        key,
        label: monthLabel(key),
        valueCents: payments
          .filter((payment) => payment.paidAt && monthKey(payment.paidAt) === key)
          .reduce((sum, payment) => sum + payment.amountCents, 0),
      })),
      statusCounts: orders.reduce<Record<string, number>>((acc, order) => {
        acc[order.status] = (acc[order.status] ?? 0) + 1;
        return acc;
      }, {}),
      computedStatus: orders.map((order) => ({
        id: order.id,
        number: order.number,
        status: order.status,
        computed: computeMacroStatus(order.items, order.status),
      })),
    };
  });
}

export async function getStock(tenantId: string) {
  return withDb(tenantId, (db) => {
    const items = db.stockItems
      .filter((item) => item.tenantId === tenantId)
      .sort((a, b) => Number(b.balance <= b.minimum) - Number(a.balance <= a.minimum) || a.name.localeCompare(b.name));
    const movements: Array<StockMovement & { itemName: string; orderNumber?: number }> = db.stockMovements
      .filter((movement) => movement.tenantId === tenantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((movement) => {
        const stock = items.find((item) => item.id === movement.stockItemId);
        const order = db.workOrders.find((entry) => entry.id === movement.workOrderId);
        return { ...movement, itemName: stock?.name ?? "Item removido", orderNumber: order?.number };
      });

    return {
      items,
      movements,
      totalValueCents: items.reduce((sum, item) => sum + Math.round(item.balance * item.costCents), 0),
      lowStockCount: items.filter((item) => item.balance <= item.minimum).length,
    };
  });
}

// ---------------------------------------------------------------------------
// Climatização: equipamentos, locais e contratos preventivos
// ---------------------------------------------------------------------------

export interface SiteOption {
  id: string;
  customerId: string;
  label: string;
  address: Address;
  isPrimary: boolean;
}

export async function getCustomerSites(tenantId: string, customerId: string): Promise<SiteOption[]> {
  return withDb(tenantId, (db) =>
    db.sites
      .filter((site) => site.tenantId === tenantId && site.customerId === customerId && !site.deletedAt)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.label.localeCompare(b.label))
      .map((site) => ({
        id: site.id,
        customerId: site.customerId,
        label: site.label,
        address: site.address,
        isPrimary: site.isPrimary,
      })),
  );
}

export async function getAllSites(tenantId: string): Promise<SiteOption[]> {
  return withDb(tenantId, (db) =>
    db.sites
      .filter((site) => site.tenantId === tenantId && !site.deletedAt)
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((site) => ({
        id: site.id,
        customerId: site.customerId,
        label: site.label,
        address: site.address,
        isPrimary: site.isPrimary,
      })),
  );
}

export interface EquipmentRow {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  siteId: string;
  siteLabel: string;
  type: Equipment["type"];
  brand: string;
  model: string;
  serial?: string;
  btu: number;
  environment?: string;
  status: Equipment["status"];
  tag?: string;
  contractCode?: string;
  lastServiceAt?: string;
  nextVisitAt?: string;
}

export async function listEquipment(
  tenantId: string,
  params: { q?: string; type?: string; status?: string; customerId?: string; page?: number } = {},
): Promise<Paginated<EquipmentRow>> {
  return withDb(tenantId, (db) => {
    const term = normalizeSearch(params.q ?? "");
    const contracts = db.maintenanceContracts.filter(
      (contract) => contract.tenantId === tenantId && contract.status === "ativa" && !contract.deletedAt,
    );
    const activeContractIds = new Set(contracts.map((contract) => contract.id));
    const links = db.maintenanceContractEquipment.filter(
      (link) => link.tenantId === tenantId && activeContractIds.has(link.contractId),
    );

    const rows = db.equipment
      .filter((entry) => entry.tenantId === tenantId && !entry.deletedAt)
      .filter((entry) => (params.customerId ? entry.customerId === params.customerId : true))
      .filter((entry) => (params.type && params.type !== "todos" ? entry.type === params.type : true))
      .filter((entry) => (params.status && params.status !== "todos" ? entry.status === params.status : true))
      .filter((entry) => {
        if (!term) return true;
        const customer = findCustomer(db, tenantId, entry.customerId);
        const site = db.sites.find((item) => item.id === entry.siteId);
        const haystack = normalizeSearch(
          `${customer?.name ?? ""} ${entry.brand} ${entry.model} ${entry.serial ?? ""} ${entry.tag ?? ""} ${entry.environment ?? ""} ${site?.label ?? ""}`,
        );
        return haystack.includes(term);
      })
      .map((entry) => {
        const customer = findCustomer(db, tenantId, entry.customerId);
        const site = db.sites.find((item) => item.id === entry.siteId);
        const linkedContract = links.find((link) => link.equipmentId === entry.id);
        const contract = contracts.find((item) => item.id === linkedContract?.contractId);
        const orders = db.workOrders.filter(
          (order) => order.tenantId === tenantId && order.items.some((item) => item.equipmentId === entry.id),
        );
        const lastOrder = [...orders].sort((a, b) =>
          (b.deliveredAt ?? b.updatedAt).localeCompare(a.deliveredAt ?? a.updatedAt),
        )[0];
        const nextVisit = contract?.nextVisitAt;
        return {
          id: entry.id,
          customerId: entry.customerId,
          customerName: customer?.name ?? "Cliente removido",
          customerPhone: customer?.phone ?? "",
          siteId: entry.siteId,
          siteLabel: site?.label ?? "Local principal",
          type: entry.type,
          brand: entry.brand,
          model: entry.model,
          serial: entry.serial,
          btu: entry.btu,
          environment: entry.environment,
          status: entry.status,
          tag: entry.tag,
          contractCode: contract?.code,
          lastServiceAt: lastOrder?.deliveredAt ?? lastOrder?.updatedAt,
          nextVisitAt: nextVisit,
        } satisfies EquipmentRow;
      })
      .sort((a, b) => a.customerName.localeCompare(b.customerName) || a.model.localeCompare(b.model));

    return paginate(rows, params.page, 24);
  });
}

export async function getEquipmentOptions(tenantId: string, customerId?: string) {
  return withDb(tenantId, (db) =>
    db.equipment
      .filter((entry) => entry.tenantId === tenantId && !entry.deletedAt)
      .filter((entry) => (customerId ? entry.customerId === customerId : true))
      .sort((a, b) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model))
      .map((entry) => {
        const site = db.sites.find((item) => item.id === entry.siteId);
        return {
          id: entry.id,
          customerId: entry.customerId,
          siteId: entry.siteId,
          type: entry.type,
          label: `${entry.brand} ${entry.model}${entry.environment ? ` · ${entry.environment}` : ""}${entry.tag ? ` (${entry.tag})` : ""}`,
          siteLabel: site?.label ?? "Local principal",
        };
      }),
  );
}

export interface EquipmentDetail {
  equipment: Equipment;
  customer: Customer;
  site?: Site;
  contracts: MaintenanceContract[];
  orders: WorkOrderListItem[];
  photos: Photo[];
}

export async function getEquipmentDetail(tenantId: string, equipmentId: string): Promise<EquipmentDetail | null> {
  return withDb(tenantId, (db) => {
    const equipment = db.equipment.find(
      (entry) => entry.tenantId === tenantId && entry.id === equipmentId && !entry.deletedAt,
    );
    if (!equipment) return null;
    const customer = findCustomer(db, tenantId, equipment.customerId);
    if (!customer) return null;
    const site = db.sites.find((entry) => entry.tenantId === tenantId && entry.id === equipment.siteId);
    const contractIds = db.maintenanceContractEquipment
      .filter((link) => link.tenantId === tenantId && link.equipmentId === equipment.id)
      .map((link) => link.contractId);
    const contracts = db.maintenanceContracts
      .filter((contract) => contract.tenantId === tenantId && contractIds.includes(contract.id) && !contract.deletedAt)
      .map((contract) => {
        const pending = db.maintenanceVisits
          .filter(
            (visit) =>
              visit.tenantId === tenantId &&
              visit.contractId === contract.id &&
              visit.status !== "concluida" &&
              visit.status !== "cancelada",
          )
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
        return { ...contract, nextVisitAt: contract.nextVisitAt ?? pending?.dueDate };
      });
    const orders = db.workOrders.filter(
      (order) => order.tenantId === tenantId && order.items.some((item) => item.equipmentId === equipment.id),
    );
    const orderIds = new Set(orders.map((order) => order.id));
    return {
      equipment,
      customer,
      site,
      contracts,
      orders: buildWorkOrderRows(db, orders, tenantId).map((row) => {
        const source = orders.find((order) => order.id === row.id);
        const item = source?.items.find((entry) => entry.equipmentId === equipment.id);
        return item ? { ...row, pieces: [item.piece], piecesLabel: item.piece } : row;
      }),
      photos: db.photos.filter(
        (photo) =>
          photo.tenantId === tenantId &&
          (photo.equipmentId === equipment.id || (photo.workOrderId && orderIds.has(photo.workOrderId))),
      ),
    };
  });
}

export interface ContractRow {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  siteLabel: string;
  status: MaintenanceContract["status"];
  frequency: MaintenanceContract["frequency"];
  billingMode: MaintenanceContract["billingMode"];
  startDate: string;
  endDate?: string;
  monthlyValueCents?: number;
  perVisitValueCents?: number;
  equipmentCount: number;
  nextVisitAt?: string;
  pmocEnabled: boolean;
}

export async function listMaintenanceContracts(
  tenantId: string,
  params: { q?: string; status?: string; customerId?: string; page?: number } = {},
): Promise<Paginated<ContractRow>> {
  return withDb(tenantId, (db) => {
    const term = normalizeSearch(params.q ?? "");
    const rows = db.maintenanceContracts
      .filter((contract) => contract.tenantId === tenantId && !contract.deletedAt)
      .filter((contract) => (params.customerId ? contract.customerId === params.customerId : true))
      .filter((contract) =>
        params.status && params.status !== "todos" ? contract.status === params.status : true,
      )
      .filter((contract) => {
        if (!term) return true;
        const customer = findCustomer(db, tenantId, contract.customerId);
        return normalizeSearch(`${contract.code} ${customer?.name ?? ""}`).includes(term);
      })
      .map((contract) => {
        const customer = findCustomer(db, tenantId, contract.customerId);
        const site = db.sites.find((item) => item.id === contract.siteId);
        const equipmentCount = db.maintenanceContractEquipment.filter(
          (link) => link.tenantId === tenantId && link.contractId === contract.id,
        ).length;
        const pendingVisit = db.maintenanceVisits
          .filter(
            (visit) =>
              visit.tenantId === tenantId &&
              visit.contractId === contract.id &&
              visit.status !== "concluida" &&
              visit.status !== "cancelada",
          )
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
        return {
          id: contract.id,
          code: contract.code,
          customerId: contract.customerId,
          customerName: customer?.name ?? "Cliente removido",
          customerPhone: customer?.phone ?? "",
          siteLabel: site?.label ?? "Local principal",
          status: contract.status,
          frequency: contract.frequency,
          billingMode: contract.billingMode,
          startDate: contract.startDate,
          endDate: contract.endDate,
          monthlyValueCents: contract.monthlyValueCents,
          perVisitValueCents: contract.perVisitValueCents,
          equipmentCount,
          nextVisitAt: contract.nextVisitAt ?? pendingVisit?.dueDate,
          pmocEnabled: contract.pmocEnabled,
        } satisfies ContractRow;
      })
      .sort((a, b) => a.code.localeCompare(b.code));
    return paginate(rows, params.page, 24);
  });
}

export interface MaintenanceVisitRow extends MaintenanceVisit {
  orderNumber?: number;
  orderStatus?: WorkOrder["status"];
}

export interface ContractDetail {
  contract: MaintenanceContract;
  customer: Customer;
  site?: Site;
  equipment: Equipment[];
  visits: MaintenanceVisitRow[];
  invoices: ContractInvoice[];
  orders: WorkOrderListItem[];
}

export async function getMaintenanceContractDetail(
  tenantId: string,
  contractId: string,
): Promise<ContractDetail | null> {
  return withDb(tenantId, (db) => {
    const contract = db.maintenanceContracts.find(
      (entry) => entry.tenantId === tenantId && entry.id === contractId && !entry.deletedAt,
    );
    if (!contract) return null;
    const customer = findCustomer(db, tenantId, contract.customerId);
    if (!customer) return null;
    const site = db.sites.find((entry) => entry.tenantId === tenantId && entry.id === contract.siteId);
    const equipmentIds = db.maintenanceContractEquipment
      .filter((link) => link.tenantId === tenantId && link.contractId === contract.id)
      .map((link) => link.equipmentId);
    const equipment = db.equipment.filter(
      (entry) => entry.tenantId === tenantId && equipmentIds.includes(entry.id) && !entry.deletedAt,
    );
    const orders = db.workOrders.filter(
      (order) => order.tenantId === tenantId && order.contractId === contract.id,
    );
    const visits = db.maintenanceVisits
      .filter((visit) => visit.tenantId === tenantId && visit.contractId === contract.id)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((visit) => {
        const order = visit.workOrderId
          ? db.workOrders.find((entry) => entry.id === visit.workOrderId)
          : undefined;
        return { ...visit, orderNumber: order?.number, orderStatus: order?.status } satisfies MaintenanceVisitRow;
      });
    return {
      contract,
      customer,
      site,
      equipment,
      visits,
      invoices: db.contractInvoices
        .filter((invoice) => invoice.tenantId === tenantId && invoice.contractId === contract.id)
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
      orders: buildWorkOrderRows(db, orders, tenantId),
    };
  });
}

export interface UpcomingMaintenance {
  id: string;
  contractId: string;
  contractCode: string;
  customerName: string;
  siteLabel: string;
  dueDate: string;
  status: MaintenanceVisitStatus;
  equipmentCount: number;
  orderId?: string;
}

export async function getUpcomingMaintenance(tenantId: string, days = 30): Promise<UpcomingMaintenance[]> {
  return withDb(tenantId, (db) => {
    const limit = new Date(Date.now() + days * 86_400_000).toISOString();
    const visits = db.maintenanceVisits.filter(
      (visit) =>
        visit.tenantId === tenantId &&
        (visit.status === "prevista" || visit.status === "agendada" || visit.status === "atrasada") &&
        visit.dueDate <= limit,
    );
    return visits
      .map((visit) => {
        const contract = db.maintenanceContracts.find((entry) => entry.id === visit.contractId);
        const customer = contract ? findCustomer(db, tenantId, contract.customerId) : undefined;
        const site = contract
          ? db.sites.find((entry) => entry.tenantId === tenantId && entry.id === contract.siteId)
          : undefined;
        const equipmentCount = contract
          ? db.maintenanceContractEquipment.filter(
              (link) => link.tenantId === tenantId && link.contractId === contract.id,
            ).length
          : 0;
        return {
          id: visit.id,
          contractId: visit.contractId,
          contractCode: contract?.code ?? "CT",
          customerName: customer?.name ?? "Cliente removido",
          siteLabel: site?.label ?? "Local principal",
          dueDate: visit.dueDate,
          status: visit.status,
          equipmentCount,
          orderId: visit.workOrderId,
        } satisfies UpcomingMaintenance;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  });
}

export async function getContractOptions(tenantId: string, customerId?: string) {
  return withDb(tenantId, (db) =>
    db.maintenanceContracts
      .filter((contract) => contract.tenantId === tenantId && !contract.deletedAt)
      .filter((contract) => (customerId ? contract.customerId === customerId : true))
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((contract) => ({
        id: contract.id,
        code: contract.code,
        customerId: contract.customerId,
        label: `${contract.code} · ${contract.frequency}`,
      })),
  );
}

export async function getStaffOptions(tenantId: string) {
  return withDb(tenantId, (db) =>
    db.users
      .filter((user) => user.tenantId === tenantId && user.active)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((user) => ({ id: user.id, name: user.name, role: user.role })),
  );
}

export async function getBilling(tenantId: string) {
  return withDb(tenantId, (db) => {
    const tenant = db.tenants.find((entry) => entry.id === tenantId);
    const subscription = db.subscriptions.find((entry) => entry.tenantId === tenantId);
    if (!tenant || !subscription) return null;
    const plan = planFor(subscription.plan);
    const users = db.users.filter((user) => user.tenantId === tenantId && user.active);
    const monthOrders = db.workOrders.filter(
      (order) => order.tenantId === tenantId && monthKey(order.createdAt) === monthKey(new Date()),
    );
    const photos = db.photos.filter((photo) => photo.tenantId === tenantId);
    const storageMb = Math.round(photos.reduce((sum, photo) => sum + photo.size, 0) / (1024 * 1024) * 10) / 10;

    return {
      tenant,
      subscription,
      plan,
      plans: PLANS,
      usage: {
        users: users.length,
        workOrders: monthOrders.length,
        storageMb,
        usersPercent: Math.round((users.length / plan.limits.users) * 100),
        workOrdersPercent: Math.round((monthOrders.length / plan.limits.workOrdersPerMonth) * 100),
        storagePercent: Math.round((storageMb / (plan.limits.storageGb * 1024)) * 100),
      },
    };
  });
}

export async function getSettings(tenantId: string) {
  return withDb(tenantId, (db) => {
    const tenant = db.tenants.find((entry) => entry.id === tenantId);
    if (!tenant) return null;
    return {
      tenant,
      users: db.users.filter((user) => user.tenantId === tenantId),
      catalog: db.catalog.filter((item) => item.tenantId === tenantId),
      roleLabels: ROLE_LABEL,
    };
  });
}

export async function getTenant(tenantId: string): Promise<Tenant | null> {
  return withDb(tenantId, (db) => db.tenants.find((entry) => entry.id === tenantId) ?? null);
}

export async function getSubscription(tenantId: string): Promise<Subscription | null> {
  return withDb(tenantId, (db) => db.subscriptions.find((entry) => entry.tenantId === tenantId) ?? null);
}

export async function getCustomerOptions(tenantId: string, q?: string) {
  return withDb(tenantId, (db) => {
    const term = normalizeSearch(q ?? "");
    return db.customers
      .filter(
        (customer) =>
          customer.tenantId === tenantId &&
          !customer.deletedAt &&
          (!term ||
            normalizeSearch(customer.name).includes(term) ||
            (onlyDigits(term).length > 0 && onlyDigits(customer.phone).includes(onlyDigits(term)))),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 30)
      .map((customer) => ({
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        document: customer.document,
        address: customer.address,
      }));
  });
}

export async function getCatalog(tenantId: string): Promise<ServiceCatalogItem[]> {
  return withDb(tenantId, (db) =>
    db.catalog.filter((item) => item.tenantId === tenantId && item.active),
  );
}

export async function getPlans(): Promise<Plan[]> {
  return PLANS;
}

export async function getPlanUsage(tenantId: string) {
  const billing = await getBilling(tenantId);
  if (!billing) return null;
  return {
    plan: billing.plan,
    usage: billing.usage,
    planCode: billing.subscription.plan as PlanCode,
  };
}
