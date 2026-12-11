import "server-only";
import type {
  Address,
  Appointment,
  Customer,
  Payment,
  Photo,
  Plan,
  PlanCode,
  Quote,
  QuoteStatus,
  ServiceCatalogItem,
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
  productionProgress,
  type WorkOrderDisplayStatus,
  type WorkOrderStage,
  type WorkOrderStatus,
} from "@/domain/work-order/status";
import { effectiveQuoteStatus } from "@/domain/quote";
import { PLANS, planFor } from "@/domain/plans";
import { readDb } from "@/server/db/store";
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

function findCustomer(db: Awaited<ReturnType<typeof readDb>>, tenantId: string, customerId: string) {
  return db.customers.find((entry) => entry.tenantId === tenantId && entry.id === customerId);
}

function customerLabel(db: Awaited<ReturnType<typeof readDb>>, tenantId: string, customerId: string) {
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

export async function listCustomers(
  tenantId: string,
  params: { q?: string; page?: number; type?: string } = {},
): Promise<Paginated<CustomerListItem>> {
  return withDb((db) => {
  const term = normalizeSearch(params.q ?? "");
  const digits = onlyDigits(params.q ?? "");

  const items = db.customers
    .filter((entry) => entry.tenantId === tenantId && !entry.deletedAt)
    .filter((entry) => (params.type === "PF" || params.type === "PJ" ? entry.type === params.type : true))
    .filter((entry) => {
      if (!term) return true;
      const haystack = normalizeSearch(
        `${entry.name} ${entry.email ?? ""} ${entry.address?.city ?? ""} ${entry.address?.district ?? ""}`,
      );
      return haystack.includes(term) || (digits.length > 0 && onlyDigits(entry.phone).includes(digits));
    })
    .map((entry) => {
      const orders = db.workOrders.filter(
        (order) => order.tenantId === tenantId && order.customerId === entry.id,
      );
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

/** Leitura síncrona do cache em memória (o seed já foi carregado). */
function readDbSync() {
  const cached = dbCache;
  if (!cached) throw new Error("Banco não inicializado. Chame await readDb() antes.");
  return cached;
}

let dbCache: Awaited<ReturnType<typeof readDb>> | null = null;

/** Todas as consultas passam por aqui para garantir inicialização e escopo. */
export async function withDb<T>(fn: (db: Awaited<ReturnType<typeof readDb>>) => T): Promise<T> {
  const db = await readDb();
  dbCache = db;
  return fn(db);
}

export interface CustomerDetail {
  customer: Customer;
  orders: WorkOrderListItem[];
  quotes: QuoteListItem[];
  photos: Photo[];
}

export async function getCustomerDetail(tenantId: string, customerId: string): Promise<CustomerDetail | null> {
  return withDb((db) => {
    const customer = findCustomer(db, tenantId, customerId);
    if (!customer || customer.deletedAt) return null;
    const orders = buildWorkOrderRows(
      db.workOrders.filter((order) => order.tenantId === tenantId && order.customerId === customerId),
      tenantId,
    );
    const quotes = buildQuoteRows(
      db.quotes.filter((quote) => quote.tenantId === tenantId && quote.customerId === customerId),
      tenantId,
    );
    const photos = db.photos.filter(
      (photo) =>
        photo.tenantId === tenantId &&
        (photo.quoteId && quotes.some((quote) => quote.id === photo.quoteId)),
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
  quotes: Quote[],
  tenantId: string,
): QuoteListItem[] {
  const db = readDbSync();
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
): Promise<Paginated<QuoteListItem>> {
  return withDb((db) => {
    const term = normalizeSearch(params.q ?? "");
    const rows = buildQuoteRows(
      db.quotes.filter((quote) => quote.tenantId === tenantId),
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

export async function getQuoteDetail(tenantId: string, quoteId: string): Promise<QuoteDetail | null> {
  return withDb((db) => {
    const quote = db.quotes.find((entry) => entry.tenantId === tenantId && entry.id === quoteId);
    if (!quote) return null;
    const customer = findCustomer(db, tenantId, quote.customerId);
    if (!customer) return null;
    const order = db.workOrders.find((entry) => entry.tenantId === tenantId && entry.quoteId === quote.id && entry.status !== "cancelada");
    return {
      quote,
      customer,
      workOrderId: order?.id,
      photos: db.photos.filter((photo) => photo.tenantId === tenantId && photo.quoteId === quote.id),
    };
  });
}

export async function getQuoteByToken(token: string) {
  return withDb((db) => {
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

export function buildWorkOrderRows(orders: WorkOrder[], tenantId: string): WorkOrderListItem[] {
  const db = readDbSync();
  return [...orders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((order) => {
      const customer = findCustomer(db, tenantId, order.customerId);
      const payments = db.payments.filter((entry) => entry.tenantId === tenantId && entry.workOrderId === order.id);
      const paidCents = payments.filter((entry) => entry.status === "pago").reduce((sum, entry) => sum + entry.amountCents, 0);
      const stages = order.items.map((item) => item.stage);
      const currentStage = (["recebido", "higienizacao", "reforma", "secagem", "entrega"] as const).find((stage) =>
        stages.includes(stage),
      ) ?? "recebido";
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
  return withDb((db) => {
    const term = normalizeSearch(params.q ?? "");
    const rows = buildWorkOrderRows(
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

export async function listWorkOrdersForBoard(tenantId: string, params: { q?: string } = {}) {
  const result = await listWorkOrders(tenantId, { q: params.q, page: 1 });
  const columns: Array<{ status: WorkOrderStatus; items: WorkOrderListItem[] }> = [
    { status: "aprovada", items: [] },
    { status: "em_lavagem", items: [] },
    { status: "em_reforma", items: [] },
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
  audit: Array<{ id: string; action: string; createdAt: string; actorName: string }>;
  display: WorkOrderDisplayStatus;
}

export async function getWorkOrderDetail(tenantId: string, id: string): Promise<WorkOrderDetail | null> {
  return withDb((db) => {
    const order = db.workOrders.find((entry) => entry.tenantId === tenantId && entry.id === id);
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

export function buildScheduleItems(items: Appointment[], tenantId: string): ScheduleItem[] {
  const db = readDbSync();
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
          .map((service) =>
            service === "lavagem"
              ? "Lavagem de sofá"
              : service === "reforma"
                ? "Reparo de estofado"
                : service === "impermeabilizacao"
                  ? "Impermeabilização"
                  : "Serviço",
          )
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
  return withDb((db) => {
    const from = range.from.getTime();
    const to = range.to.getTime();
    return buildScheduleItems(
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

export async function listDeliveries(tenantId: string, day = new Date()) {
  return withDb((db) => {
    const key = dateKey(day);
    const appointments = db.appointments.filter(
      (entry) => entry.tenantId === tenantId && entry.type === "entrega" && dateKey(entry.startsAt) === key,
    );
    const scheduled = buildScheduleItems(appointments, tenantId).map((item) => {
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
      db.workOrders.filter((order) => order.tenantId === tenantId && order.status === "pronta"),
      tenantId,
    )
      .filter((order) => !appointments.some((appointment) => appointment.workOrderId === order.id))
      .map((order) => ({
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
        assigneeId: undefined,
        assigneeName: undefined,
        notes: "Entrega ainda sem horário definido",
        conflict: false,
        totalCents: order.totalCents,
        paymentState: order.paymentState,
      }));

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

export async function getDashboard(tenantId: string): Promise<DashboardData> {
  return withDb((db) => {
    const now = new Date();
    const currentKey = monthKey(now);
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const previousKey = monthKey(previous);
    const orders = db.workOrders.filter((order) => order.tenantId === tenantId);
    const payments = db.payments.filter((payment) => payment.tenantId === tenantId);
    const paid = payments.filter((payment) => payment.status === "pago" && payment.paidAt);

    const monthRevenueCents = paid
      .filter((payment) => monthKey(payment.paidAt!) === currentKey)
      .reduce((sum, payment) => sum + payment.amountCents, 0);
    const lastMonthRevenueCents = paid
      .filter((payment) => monthKey(payment.paidAt!) === previousKey)
      .reduce((sum, payment) => sum + payment.amountCents, 0);

    const todayAppointments = db.appointments.filter(
      (appointment) => appointment.tenantId === tenantId && dateKey(appointment.startsAt) === dateKey(now),
    );

    const statusCounts: Record<WorkOrderStatus, number> = {
      orcada: 0,
      aprovada: 0,
      em_lavagem: 0,
      em_reforma: 0,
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
        todayAppointments.filter((appointment) => appointment.type !== "entrega"),
        tenantId,
      ),
      recentOrders: buildWorkOrderRows(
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
          effectiveQuoteStatus(quote) !== "expirado",
      ).length,
      overduePayments: payments.filter(
        (payment) =>
          payment.status === "pendente" && new Date(payment.dueDate).getTime() < now.getTime(),
      ).length,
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
              (appointment) => appointment.tenantId === tenantId && dateKey(appointment.startsAt) === key,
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
  return withDb((db) => {
    const now = new Date();
    const payments = db.payments.filter((payment) => payment.tenantId === tenantId);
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

    return {
      receivedThisMonthCents,
      receivableCents: receivable.reduce((sum, row) => sum + row.amountCents, 0),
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
      monthly: months,
      byMethod,
    };
  });
}

export async function getReports(tenantId: string) {
  return withDb((db) => {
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
            service === "lavagem"
              ? "Higienização / lavagem"
              : service === "reforma"
                ? "Reforma"
                : service === "impermeabilizacao"
                  ? "Impermeabilização"
                  : "Outros";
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
      averageStageHours: (["higienizacao", "reforma", "secagem"] as const).map((stage) => {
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
  return withDb((db) => {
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

export async function getBilling(tenantId: string) {
  return withDb((db) => {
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
  return withDb((db) => {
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
  return withDb((db) => db.tenants.find((entry) => entry.id === tenantId) ?? null);
}

export async function getSubscription(tenantId: string): Promise<Subscription | null> {
  return withDb((db) => db.subscriptions.find((entry) => entry.tenantId === tenantId) ?? null);
}

export async function getCustomerOptions(tenantId: string, q?: string) {
  return withDb((db) => {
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
  return withDb((db) =>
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
