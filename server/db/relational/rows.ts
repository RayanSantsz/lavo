/**
 * Mapeamento DatabaseShape → colunas do schema relacional (0002_relacional).
 *
 * Esta é a mesma regra do importador `scripts/import-jsonb.mjs`; a paridade é
 * verificada por `tests/unit/relational-parity.test.ts` para que os dois
 * caminhos não divirjam. O store NUNCA lê linhas das tabelas diretamente: a
 * leitura usa `app_tenant_snapshot()` e a escrita usa estes mapeadores.
 */
import { createHash } from "node:crypto";
import type {
  Appointment,
  AuditLog,
  ContractInvoice,
  Customer,
  DatabaseShape,
  Equipment,
  Expense,
  MaintenanceContract,
  MaintenanceContractEquipment,
  MaintenanceVisit,
  Payment,
  Photo,
  Quote,
  QuoteItem,
  ServiceCatalogItem,
  Site,
  StockItem,
  StockMovement,
  Subscription,
  Tenant,
  User,
  WorkOrder,
  WorkOrderItem,
} from "@/domain/entities";

export type Row = Record<string, unknown>;

export const ENUMS = {
  role: ["owner", "manager", "attendant", "technician"],
  customerType: ["PF", "PJ"],
  serviceLine: ["estofados", "climatizacao"],
  serviceCategory: [
    "lavagem",
    "reforma",
    "impermeabilizacao",
    "outro",
    "diagnostico_ar",
    "higienizacao_ar",
    "manutencao_ar",
    "reparo_ar",
    "recarga_gas",
    "instalacao_ar",
  ],
  quoteStatus: ["rascunho", "enviado", "aprovado", "recusado", "expirado"],
  workOrderStatus: [
    "orcada",
    "aprovada",
    "em_lavagem",
    "em_reforma",
    "em_manutencao",
    "pronta",
    "entregue",
    "cancelada",
  ],
  workOrderStage: [
    "recebido",
    "higienizacao",
    "reforma",
    "secagem",
    "entrega",
    "diagnostico",
    "execucao",
    "teste",
  ],
  photoKind: ["antes", "depois", "detalhe"],
  paymentMethod: ["pix", "cartao", "dinheiro", "boleto"],
  paymentStatus: ["pendente", "pago", "estornado"],
  appointmentType: ["coleta", "servico", "entrega", "manutencao"],
  equipmentType: [
    "split_hi_wall",
    "split_piso_teto",
    "cassete",
    "janela",
    "multi_split",
    "portatil",
    "outro",
  ],
  equipmentStatus: ["ativo", "manutencao", "inativo"],
  maintenanceFrequency: ["mensal", "bimestral", "trimestral", "semestral", "anual"],
  maintenanceContractStatus: ["ativa", "suspensa", "encerrada"],
  maintenanceBillingMode: ["mensal", "por_visita", "anual"],
  maintenanceVisitStatus: ["prevista", "agendada", "concluida", "atrasada", "cancelada"],
  contractInvoiceStatus: ["aberta", "paga", "vencida"],
  planCode: ["essencial", "profissional", "escala"],
  subscriptionStatus: ["trial", "ativa", "inadimplente", "cancelada"],
  billingProvider: ["asaas", "stripe", "manual"],
  invoiceStatus: ["paga", "aberta", "vencida"],
  stockMovementType: ["entrada", "saida", "ajuste"],
  actorType: ["user", "system", "public"],
  storageProvider: ["local", "supabase", "seed", "missing"],
  expenseStatus: ["pendente", "pago"],
  stockCategory: ["insumo", "peca", "gas", "epi", "outro"],
} as const satisfies Record<string, readonly string[]>;

export const ADDRESS_COLUMNS = [
  "address_cep",
  "address_street",
  "address_number",
  "address_complement",
  "address_district",
  "address_city",
  "address_state",
  "address_latitude",
  "address_longitude",
] as const;

export const TRAVEL_COLUMNS = [
  "travel_origin_label",
  "travel_destination_label",
  "travel_distance_km",
  "travel_billable_km",
  "travel_rate_cents_per_km",
  "travel_total_cents",
  "travel_round_trip",
] as const;

export interface TableSpec {
  table: string;
  columns: readonly string[];
  conflict: readonly string[];
  appendOnly?: boolean;
  /** Tabela raiz: o app só faz UPDATE; INSERT é exclusivo de app_signup. */
  updateOnly?: boolean;
  jsonColumns?: readonly string[];
  arrayCasts?: Readonly<Record<string, string>>;
}

/** Ordem de FK: pais antes de filhas no INSERT; inversa no soft delete. */
export const TABLE_ORDER = [
  "tenants",
  "users",
  "customers",
  "sites",
  "equipment",
  "service_catalog",
  "maintenance_contracts",
  "maintenance_contract_equipment",
  "quotes",
  "quote_items",
  "work_orders",
  "work_order_items",
  "work_order_stage_history",
  "subscriptions",
  "subscription_invoices",
  "photos",
  "payments",
  "appointments",
  "maintenance_visits",
  "contract_invoices",
  "stock_items",
  "stock_movements",
  "expenses",
  "audit_logs",
] as const;

export type TableName = (typeof TABLE_ORDER)[number];

export const TABLE_SPECS: Record<TableName, TableSpec> = {
  tenants: {
    table: "tenants",
    updateOnly: true,
    columns: [
      "id",
      "name",
      "document",
      "phone",
      "email",
      "plan",
      "logo_url",
      "segments",
      "onboarding_completed",
      "technical_responsible_name",
      "technical_responsible_document",
      "art_number",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
    arrayCasts: { segments: "service_line[]" },
  },
  users: {
    table: "users",
    columns: [
      "id",
      "tenant_id",
      "name",
      "email",
      "role",
      "phone",
      "password_hash",
      "active",
      "session_version",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  customers: {
    table: "customers",
    columns: [
      "id",
      "tenant_id",
      "type",
      "name",
      "document",
      "phone",
      "email",
      "consent_granted",
      "consent_at",
      "consent_source",
      "origin",
      "notes",
      ...ADDRESS_COLUMNS,
      "created_by",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  sites: {
    table: "sites",
    columns: [
      "id",
      "tenant_id",
      "customer_id",
      "label",
      ...ADDRESS_COLUMNS,
      "access_notes",
      "is_primary",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  equipment: {
    table: "equipment",
    columns: [
      "id",
      "tenant_id",
      "customer_id",
      "site_id",
      "type",
      "brand",
      "model",
      "serial",
      "btu",
      "voltage",
      "environment",
      "indoor_unit",
      "outdoor_unit",
      "installed_at",
      "warranty_until",
      "status",
      "notes",
      "tag",
      "created_by",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  service_catalog: {
    table: "service_catalog",
    columns: [
      "id",
      "tenant_id",
      "name",
      "line",
      "category",
      "base_price_cents",
      "unit",
      "estimated_minutes",
      "active",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  maintenance_contracts: {
    table: "maintenance_contracts",
    columns: [
      "id",
      "tenant_id",
      "customer_id",
      "site_id",
      "code",
      "status",
      "frequency",
      "billing_mode",
      "start_date",
      "end_date",
      "monthly_value_cents",
      "per_visit_value_cents",
      "next_visit_at",
      "assignee_id",
      "pmoc_enabled",
      "technical_responsible_name",
      "technical_responsible_document",
      "art_number",
      "notes",
      "created_by",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  maintenance_contract_equipment: {
    table: "maintenance_contract_equipment",
    columns: ["contract_id", "equipment_id", "tenant_id", "created_at", "deleted_at"],
    conflict: ["contract_id", "equipment_id"],
  },
  quotes: {
    table: "quotes",
    columns: [
      "id",
      "tenant_id",
      "number",
      "customer_id",
      "line",
      "site_id",
      "status",
      "discount_cents",
      "total_cents",
      "valid_until",
      "notes",
      ...TRAVEL_COLUMNS,
      "public_token",
      "sent_at",
      "approved_at",
      "created_by",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  quote_items: {
    table: "quote_items",
    columns: [
      "id",
      "tenant_id",
      "quote_id",
      "position",
      "description",
      "service_id",
      "line",
      "category",
      "equipment_id",
      "quantity",
      "unit_price_cents",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  work_orders: {
    table: "work_orders",
    columns: [
      "id",
      "tenant_id",
      "number",
      "customer_id",
      "quote_id",
      "line",
      "site_id",
      "contract_id",
      "status",
      "deadline",
      "scheduled_at",
      "total_cents",
      "notes",
      "internal_notes",
      "assignee_id",
      "delivered_at",
      "canceled_at",
      "cancel_reason",
      "created_by",
      "created_via",
      ...ADDRESS_COLUMNS,
      ...TRAVEL_COLUMNS,
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  work_order_items: {
    table: "work_order_items",
    columns: [
      "id",
      "tenant_id",
      "work_order_id",
      "position",
      "piece",
      "line",
      "services",
      "equipment_id",
      "checklist",
      "measurements",
      "stage",
      "price_cents",
      "assignee_id",
      "deleted_at",
    ],
    conflict: ["id"],
    jsonColumns: ["checklist", "measurements"],
    arrayCasts: { services: "service_category[]" },
  },
  work_order_stage_history: {
    table: "work_order_stage_history",
    columns: ["id", "tenant_id", "work_order_item_id", "stage", "actor_id", "created_at"],
    conflict: ["id"],
    appendOnly: true,
  },
  subscriptions: {
    table: "subscriptions",
    columns: [
      "id",
      "tenant_id",
      "plan",
      "status",
      "cycle_start",
      "cycle_end",
      "provider",
      "external_id",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  subscription_invoices: {
    table: "subscription_invoices",
    columns: [
      "id",
      "tenant_id",
      "subscription_id",
      "amount_cents",
      "status",
      "due_date",
      "paid_at",
      "external_id",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  photos: {
    table: "photos",
    columns: [
      "id",
      "tenant_id",
      "work_order_id",
      "quote_id",
      "equipment_id",
      "kind",
      "key",
      "content_type",
      "size",
      "storage_provider",
      "checksum",
      "created_by",
      "created_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  payments: {
    table: "payments",
    columns: [
      "id",
      "tenant_id",
      "work_order_id",
      "amount_cents",
      "method",
      "status",
      "due_date",
      "paid_at",
      "created_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  appointments: {
    table: "appointments",
    columns: [
      "id",
      "tenant_id",
      "work_order_id",
      "type",
      "starts_at",
      "ends_at",
      "assignee_id",
      "contract_id",
      "notes",
      "created_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  maintenance_visits: {
    table: "maintenance_visits",
    columns: [
      "id",
      "tenant_id",
      "contract_id",
      "period_key",
      "due_date",
      "status",
      "work_order_id",
      "appointment_id",
      "completed_at",
      "created_at",
    ],
    conflict: ["id"],
  },
  contract_invoices: {
    table: "contract_invoices",
    columns: [
      "id",
      "tenant_id",
      "contract_id",
      "period_key",
      "amount_cents",
      "due_date",
      "status",
      "paid_at",
      "created_at",
    ],
    conflict: ["id"],
  },
  stock_items: {
    table: "stock_items",
    columns: [
      "id",
      "tenant_id",
      "name",
      "category",
      "unit",
      "balance",
      "minimum",
      "cost_cents",
      "created_at",
      "updated_at",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  stock_movements: {
    table: "stock_movements",
    columns: [
      "id",
      "tenant_id",
      "stock_item_id",
      "type",
      "quantity",
      "reason",
      "work_order_id",
      "equipment_id",
      "created_by",
      "created_at",
    ],
    conflict: ["id"],
    appendOnly: true,
  },
  expenses: {
    table: "expenses",
    columns: [
      "id",
      "tenant_id",
      "description",
      "category",
      "amount_cents",
      "due_date",
      "paid_at",
      "status",
      "deleted_at",
    ],
    conflict: ["id"],
  },
  audit_logs: {
    table: "audit_logs",
    columns: [
      "id",
      "tenant_id",
      "actor_type",
      "actor_id",
      "action",
      "entity",
      "entity_id",
      "before",
      "after",
      "created_at",
    ],
    conflict: ["id"],
    jsonColumns: ["before", "after"],
    appendOnly: true,
  },
} satisfies Record<TableName, TableSpec>;

// ---------------------------------------------------------------------------
// Utilidades de validação (mesmos erros do importador, sem PII)
// ---------------------------------------------------------------------------

function fail(pathLabel: string, message: string): never {
  throw new Error(`${pathLabel}: ${message}`);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(pathLabel: string, value: unknown): string {
  if (typeof value !== "string") fail(pathLabel, "esperado texto");
  return value;
}

function requiredText(pathLabel: string, value: unknown): string {
  const valueText = text(pathLabel, value);
  if (valueText.trim() === "") fail(pathLabel, "texto vazio");
  return valueText;
}

function textOrNull(pathLabel: string, value: unknown): string | null {
  if (value == null) return null;
  return text(pathLabel, value);
}

function textDefault(pathLabel: string, value: unknown, fallback = ""): string {
  if (value == null) return fallback;
  return text(pathLabel, value);
}

function emailValue(pathLabel: string, value: unknown): string {
  return requiredText(pathLabel, value).trim().toLowerCase();
}

function booleanValue(pathLabel: string, value: unknown, fallback?: boolean): boolean {
  if (value == null) {
    if (fallback === undefined) fail(pathLabel, "booleano obrigatório");
    return fallback;
  }
  if (typeof value !== "boolean") fail(pathLabel, "esperado booleano");
  return value;
}

function integerValue(pathLabel: string, value: unknown, fallback?: number): number {
  if (value == null) {
    if (fallback === undefined) fail(pathLabel, "inteiro obrigatório");
    return fallback;
  }
  if (typeof value !== "number" || !Number.isInteger(value)) fail(pathLabel, "esperado inteiro");
  return value;
}

function numberValue(pathLabel: string, value: unknown, fallback?: number): number {
  if (value == null) {
    if (fallback === undefined) fail(pathLabel, "número obrigatório");
    return fallback;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) fail(pathLabel, "esperado número finito");
  return value;
}

function enumValue(
  pathLabel: string,
  value: unknown,
  allowed: readonly string[],
  fallback?: string,
): string {
  if (value == null || value === "") {
    if (fallback === undefined) fail(pathLabel, `enum obrigatório (${allowed.join(", ")})`);
    return fallback;
  }
  const valueText = text(pathLabel, value);
  if (!allowed.includes(valueText)) {
    fail(pathLabel, `valor "${valueText}" fora do enum (${allowed.join(", ")})`);
  }
  return valueText;
}

function enumOrNull(pathLabel: string, value: unknown, allowed: readonly string[]): string | null {
  if (value == null || value === "") return null;
  return enumValue(pathLabel, value, allowed);
}

function enumArray(
  pathLabel: string,
  value: unknown,
  allowed: readonly string[],
  fallback: readonly string[] = [],
): string[] {
  if (value == null) return [...fallback];
  if (!Array.isArray(value)) fail(pathLabel, "esperado array");
  return value.map((entry, index) => enumValue(`${pathLabel}[${index}]`, entry, allowed));
}

function isoOrNull(pathLabel: string, value: unknown): string | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) fail(pathLabel, "data inválida");
  return date.toISOString();
}

function isoRequired(pathLabel: string, value: unknown): string {
  const iso = isoOrNull(pathLabel, value);
  if (!iso) fail(pathLabel, "data obrigatória");
  return iso;
}

function jsonOrNull(pathLabel: string, value: unknown, kind: "any" | "array" | "object" = "any") {
  if (value == null) return null;
  if (kind === "array" && !Array.isArray(value)) fail(pathLabel, "esperado array JSON");
  if (kind === "object" && !isObject(value)) fail(pathLabel, "esperado objeto JSON");
  try {
    // Mesma normalização do JSONB: chaves com undefined somem. Sem isso, o
    // comparador interno veria `{ a: undefined }` onde o banco tem `{}`.
    return JSON.parse(JSON.stringify(value)) as unknown;
  } catch {
    fail(pathLabel, "JSON não serializável");
  }
}

function extra<T>(entity: object, key: string): T | undefined {
  return (entity as Record<string, unknown>)[key] as T | undefined;
}

function addressColumns(pathLabel: string, address: unknown): Row {
  const out: Row = Object.fromEntries(ADDRESS_COLUMNS.map((column) => [column, null]));
  if (address == null) return out;
  if (!isObject(address)) fail(pathLabel, "endereço deve ser objeto");

  const state = textOrNull(`${pathLabel}.state`, address.state);
  if (state != null && state.trim().length > 2) fail(`${pathLabel}.state`, "UF deve ter no máximo 2 caracteres");

  out.address_cep = textOrNull(`${pathLabel}.cep`, address.cep);
  out.address_street = textOrNull(`${pathLabel}.street`, address.street);
  out.address_number = textOrNull(`${pathLabel}.number`, address.number);
  out.address_complement = textOrNull(`${pathLabel}.complement`, address.complement);
  out.address_district = textOrNull(`${pathLabel}.district`, address.district);
  out.address_city = textOrNull(`${pathLabel}.city`, address.city);
  out.address_state = state == null || state.trim() === "" ? null : state.trim();
  out.address_latitude =
    address.latitude == null ? null : numberValue(`${pathLabel}.latitude`, address.latitude);
  out.address_longitude =
    address.longitude == null ? null : numberValue(`${pathLabel}.longitude`, address.longitude);
  return out;
}

function travelColumns(pathLabel: string, travel: unknown): Row {
  const out: Row = Object.fromEntries(TRAVEL_COLUMNS.map((column) => [column, null]));
  if (travel == null) return out;
  if (!isObject(travel)) fail(pathLabel, "travel deve ser objeto");

  out.travel_origin_label = requiredText(`${pathLabel}.originLabel`, travel.originLabel);
  out.travel_destination_label = requiredText(`${pathLabel}.destinationLabel`, travel.destinationLabel);
  out.travel_distance_km = numberValue(`${pathLabel}.distanceKm`, travel.distanceKm);
  out.travel_billable_km = numberValue(`${pathLabel}.billableKm`, travel.billableKm);
  out.travel_rate_cents_per_km = integerValue(`${pathLabel}.rateCentsPerKm`, travel.rateCentsPerKm);
  out.travel_total_cents = integerValue(`${pathLabel}.totalCents`, travel.totalCents);
  out.travel_round_trip = booleanValue(`${pathLabel}.roundTrip`, travel.roundTrip);
  return out;
}

function actorTypeFor(actorId: string | null): string {
  if (actorId == null || actorId === "") return "system";
  if (actorId === "public") return "public";
  return "user";
}

function stageActor(by: unknown, pathLabel: string): string | null {
  if (by === "public") return null;
  return requiredText(pathLabel, by);
}

function photoStorageProvider(photo: Photo & { storageProvider?: unknown }, pathLabel: string): string {
  if (photo.storageProvider != null) {
    return enumValue(`${pathLabel}.storageProvider`, photo.storageProvider, ENUMS.storageProvider);
  }
  return photo.key.startsWith("seed/") ? "seed" : "local";
}

function workOrderCreatedVia(order: WorkOrder, pathLabel: string): string {
  const raw = extra<unknown>(order, "createdVia");
  const explicit =
    raw == null ? null : enumValue(`${pathLabel}.createdVia`, raw, ["user", "public", "system"]);
  if (explicit) return explicit;
  if (order.createdBy === "public") return "public";
  if (order.createdBy == null) fail(`${pathLabel}.createdBy`, "createdBy obrigatório fora do ator public");
  return "user";
}

// ---------------------------------------------------------------------------
// Mapeamento DatabaseShape → colunas
// ---------------------------------------------------------------------------

export function mapTenant(tenant: Tenant, pathLabel = "tenant"): Row {
  const created = isoRequired(`${pathLabel}.createdAt`, tenant.createdAt);
  return {
    id: requiredText(`${pathLabel}.id`, tenant.id),
    name: requiredText(`${pathLabel}.name`, tenant.name),
    document: textDefault(`${pathLabel}.document`, tenant.document, ""),
    phone: textDefault(`${pathLabel}.phone`, tenant.phone, ""),
    email: textDefault(`${pathLabel}.email`, tenant.email, ""),
    plan: enumValue(`${pathLabel}.plan`, tenant.plan, ENUMS.planCode, "essencial"),
    logo_url: textOrNull(`${pathLabel}.logoUrl`, tenant.logoUrl),
    segments: enumArray(`${pathLabel}.segments`, tenant.segments, ENUMS.serviceLine, ["estofados"]),
    onboarding_completed: booleanValue(`${pathLabel}.onboardingCompleted`, tenant.onboardingCompleted, true),
    technical_responsible_name: textOrNull(
      `${pathLabel}.technicalResponsibleName`,
      tenant.technicalResponsibleName,
    ),
    technical_responsible_document: textOrNull(
      `${pathLabel}.technicalResponsibleDocument`,
      tenant.technicalResponsibleDocument,
    ),
    art_number: textOrNull(`${pathLabel}.artNumber`, tenant.artNumber),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, extra(tenant, "updatedAt")) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(tenant, "deletedAt")),
  };
}

export function mapUser(user: User, pathLabel = "user"): Row {
  const created = isoRequired(`${pathLabel}.createdAt`, user.createdAt);
  return {
    id: requiredText(`${pathLabel}.id`, user.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, user.tenantId),
    name: requiredText(`${pathLabel}.name`, user.name),
    email: emailValue(`${pathLabel}.email`, user.email),
    role: enumValue(`${pathLabel}.role`, user.role, ENUMS.role, "attendant"),
    phone: textOrNull(`${pathLabel}.phone`, user.phone),
    password_hash: requiredText(`${pathLabel}.passwordHash`, user.passwordHash),
    active: booleanValue(`${pathLabel}.active`, user.active, true),
    session_version: integerValue(`${pathLabel}.sessionVersion`, user.sessionVersion, 0),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, extra(user, "updatedAt")) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(user, "deletedAt")),
  };
}

export function mapCustomer(customer: Customer, pathLabel = "customer"): Row {
  const consent = customer.consent ?? { granted: false };
  if (!isObject(consent)) fail(`${pathLabel}.consent`, "consent deve ser objeto");
  const granted = booleanValue(`${pathLabel}.consent.granted`, consent.granted, false);
  const consentAt = isoOrNull(`${pathLabel}.consent.at`, consent.at);
  if (granted && !consentAt) fail(`${pathLabel}.consent.at`, "consentimento concedido exige data");
  const created = isoRequired(`${pathLabel}.createdAt`, customer.createdAt);
  return {
    id: requiredText(`${pathLabel}.id`, customer.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, customer.tenantId),
    type: enumValue(`${pathLabel}.type`, customer.type, ENUMS.customerType, "PF"),
    name: requiredText(`${pathLabel}.name`, customer.name),
    document: textOrNull(`${pathLabel}.document`, customer.document),
    phone: textDefault(`${pathLabel}.phone`, customer.phone, ""),
    email: textOrNull(`${pathLabel}.email`, customer.email),
    consent_granted: granted,
    consent_at: consentAt,
    consent_source: textOrNull(`${pathLabel}.consent.source`, consent.source),
    origin: textOrNull(`${pathLabel}.origin`, customer.origin),
    notes: textOrNull(`${pathLabel}.notes`, customer.notes),
    ...addressColumns(`${pathLabel}.address`, customer.address),
    created_by: requiredText(`${pathLabel}.createdBy`, customer.createdBy),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, customer.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, customer.deletedAt),
  };
}

export function mapSite(site: Site, pathLabel = "site"): Row {
  const created = isoRequired(`${pathLabel}.createdAt`, site.createdAt);
  return {
    id: requiredText(`${pathLabel}.id`, site.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, site.tenantId),
    customer_id: requiredText(`${pathLabel}.customerId`, site.customerId),
    label: requiredText(`${pathLabel}.label`, site.label),
    ...addressColumns(`${pathLabel}.address`, site.address),
    access_notes: textOrNull(`${pathLabel}.accessNotes`, site.accessNotes),
    is_primary: booleanValue(`${pathLabel}.isPrimary`, site.isPrimary, true),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, site.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, site.deletedAt),
  };
}

export function mapEquipment(equipment: Equipment, pathLabel = "equipment"): Row {
  const created = isoRequired(`${pathLabel}.createdAt`, equipment.createdAt);
  const btu = integerValue(`${pathLabel}.btu`, equipment.btu);
  if (btu <= 0) fail(`${pathLabel}.btu`, "deve ser maior que zero");
  return {
    id: requiredText(`${pathLabel}.id`, equipment.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, equipment.tenantId),
    customer_id: requiredText(`${pathLabel}.customerId`, equipment.customerId),
    site_id: requiredText(`${pathLabel}.siteId`, equipment.siteId),
    type: enumValue(`${pathLabel}.type`, equipment.type, ENUMS.equipmentType),
    brand: requiredText(`${pathLabel}.brand`, equipment.brand),
    model: requiredText(`${pathLabel}.model`, equipment.model),
    serial: textOrNull(`${pathLabel}.serial`, equipment.serial),
    btu,
    voltage: textOrNull(`${pathLabel}.voltage`, equipment.voltage),
    environment: textOrNull(`${pathLabel}.environment`, equipment.environment),
    indoor_unit: textOrNull(`${pathLabel}.indoorUnit`, equipment.indoorUnit),
    outdoor_unit: textOrNull(`${pathLabel}.outdoorUnit`, equipment.outdoorUnit),
    installed_at: isoOrNull(`${pathLabel}.installedAt`, equipment.installedAt),
    warranty_until: isoOrNull(`${pathLabel}.warrantyUntil`, equipment.warrantyUntil),
    status: enumValue(`${pathLabel}.status`, equipment.status, ENUMS.equipmentStatus, "ativo"),
    notes: textOrNull(`${pathLabel}.notes`, equipment.notes),
    tag: textOrNull(`${pathLabel}.tag`, equipment.tag),
    created_by: requiredText(`${pathLabel}.createdBy`, equipment.createdBy),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, equipment.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, equipment.deletedAt),
  };
}

export function mapCatalog(item: ServiceCatalogItem, pathLabel = "catalog"): Row {
  const created = isoRequired(`${pathLabel}.createdAt`, item.createdAt);
  const price = integerValue(`${pathLabel}.basePriceCents`, item.basePriceCents);
  const minutes = integerValue(`${pathLabel}.estimatedMinutes`, item.estimatedMinutes);
  if (price < 0) fail(`${pathLabel}.basePriceCents`, "não pode ser negativo");
  if (minutes < 0) fail(`${pathLabel}.estimatedMinutes`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, item.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, item.tenantId),
    name: requiredText(`${pathLabel}.name`, item.name),
    line: enumOrNull(`${pathLabel}.line`, item.line, ENUMS.serviceLine),
    category: enumValue(`${pathLabel}.category`, item.category, ENUMS.serviceCategory),
    base_price_cents: price,
    unit: requiredText(`${pathLabel}.unit`, item.unit),
    estimated_minutes: minutes,
    active: booleanValue(`${pathLabel}.active`, item.active, true),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, extra(item, "updatedAt")) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(item, "deletedAt")),
  };
}

export function mapMaintenanceContract(contract: MaintenanceContract, pathLabel = "maintenanceContract"): Row {
  const start = isoRequired(`${pathLabel}.startDate`, contract.startDate);
  const end = isoOrNull(`${pathLabel}.endDate`, contract.endDate);
  if (end && end < start) fail(`${pathLabel}.endDate`, "deve ser posterior a startDate");
  const created = isoRequired(`${pathLabel}.createdAt`, contract.createdAt);
  const monthly =
    contract.monthlyValueCents == null
      ? null
      : integerValue(`${pathLabel}.monthlyValueCents`, contract.monthlyValueCents);
  const perVisit =
    contract.perVisitValueCents == null
      ? null
      : integerValue(`${pathLabel}.perVisitValueCents`, contract.perVisitValueCents);
  if (monthly != null && monthly < 0) fail(`${pathLabel}.monthlyValueCents`, "não pode ser negativo");
  if (perVisit != null && perVisit < 0) fail(`${pathLabel}.perVisitValueCents`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, contract.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, contract.tenantId),
    customer_id: requiredText(`${pathLabel}.customerId`, contract.customerId),
    site_id: requiredText(`${pathLabel}.siteId`, contract.siteId),
    code: requiredText(`${pathLabel}.code`, contract.code),
    status: enumValue(`${pathLabel}.status`, contract.status, ENUMS.maintenanceContractStatus, "ativa"),
    frequency: enumValue(`${pathLabel}.frequency`, contract.frequency, ENUMS.maintenanceFrequency),
    billing_mode: enumValue(`${pathLabel}.billingMode`, contract.billingMode, ENUMS.maintenanceBillingMode),
    start_date: start,
    end_date: end,
    monthly_value_cents: monthly,
    per_visit_value_cents: perVisit,
    next_visit_at: isoOrNull(`${pathLabel}.nextVisitAt`, contract.nextVisitAt),
    assignee_id: textOrNull(`${pathLabel}.assigneeId`, contract.assigneeId),
    pmoc_enabled: booleanValue(`${pathLabel}.pmocEnabled`, contract.pmocEnabled, false),
    technical_responsible_name: textOrNull(
      `${pathLabel}.technicalResponsibleName`,
      contract.technicalResponsibleName,
    ),
    technical_responsible_document: textOrNull(
      `${pathLabel}.technicalResponsibleDocument`,
      contract.technicalResponsibleDocument,
    ),
    art_number: textOrNull(`${pathLabel}.artNumber`, contract.artNumber),
    notes: textOrNull(`${pathLabel}.notes`, contract.notes),
    created_by: requiredText(`${pathLabel}.createdBy`, contract.createdBy),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, contract.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, contract.deletedAt),
  };
}

export function mapMaintenanceContractEquipment(
  row: MaintenanceContractEquipment,
  pathLabel = "maintenanceContractEquipment",
): Row {
  return {
    contract_id: requiredText(`${pathLabel}.contractId`, row.contractId),
    equipment_id: requiredText(`${pathLabel}.equipmentId`, row.equipmentId),
    tenant_id: requiredText(`${pathLabel}.tenantId`, row.tenantId),
    created_at: isoRequired(`${pathLabel}.createdAt`, row.createdAt),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(row, "deletedAt")),
  };
}

export function mapQuoteRow(quote: Quote, pathLabel = "quote"): Row {
  const created = isoRequired(`${pathLabel}.createdAt`, quote.createdAt);
  const discount = integerValue(`${pathLabel}.discountCents`, quote.discountCents, 0);
  const total = integerValue(`${pathLabel}.totalCents`, quote.totalCents, 0);
  if (discount < 0) fail(`${pathLabel}.discountCents`, "não pode ser negativo");
  if (total < 0) fail(`${pathLabel}.totalCents`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, quote.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, quote.tenantId),
    number: integerValue(`${pathLabel}.number`, quote.number),
    customer_id: requiredText(`${pathLabel}.customerId`, quote.customerId),
    line: enumOrNull(`${pathLabel}.line`, quote.line, ENUMS.serviceLine),
    site_id: textOrNull(`${pathLabel}.siteId`, quote.siteId),
    status: enumValue(`${pathLabel}.status`, quote.status, ENUMS.quoteStatus, "rascunho"),
    discount_cents: discount,
    total_cents: total,
    valid_until: isoRequired(`${pathLabel}.validUntil`, quote.validUntil),
    notes: textOrNull(`${pathLabel}.notes`, quote.notes),
    ...travelColumns(`${pathLabel}.travel`, quote.travel),
    public_token: requiredText(`${pathLabel}.publicToken`, quote.publicToken),
    sent_at: isoOrNull(`${pathLabel}.sentAt`, quote.sentAt),
    approved_at: isoOrNull(`${pathLabel}.approvedAt`, quote.approvedAt),
    created_by: requiredText(`${pathLabel}.createdBy`, quote.createdBy),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, quote.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(quote, "deletedAt")),
  };
}

export function mapQuoteItemRow(
  item: QuoteItem,
  quote: Quote,
  position: number,
  pathLabel = "quoteItem",
): Row {
  const quantity = integerValue(`${pathLabel}.quantity`, item.quantity);
  const unitPrice = integerValue(`${pathLabel}.unitPriceCents`, item.unitPriceCents);
  if (quantity <= 0) fail(`${pathLabel}.quantity`, "deve ser maior que zero");
  if (unitPrice < 0) fail(`${pathLabel}.unitPriceCents`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, item.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, quote.tenantId),
    quote_id: requiredText(`${pathLabel}.quoteId`, quote.id),
    position,
    description: requiredText(`${pathLabel}.description`, item.description),
    service_id: textOrNull(`${pathLabel}.serviceId`, item.serviceId),
    line: enumOrNull(`${pathLabel}.line`, item.line, ENUMS.serviceLine),
    category: enumValue(`${pathLabel}.category`, item.category, ENUMS.serviceCategory),
    equipment_id: textOrNull(`${pathLabel}.equipmentId`, item.equipmentId),
    quantity,
    unit_price_cents: unitPrice,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(item, "deletedAt")),
  };
}

export function mapWorkOrderRow(order: WorkOrder, pathLabel = "workOrder"): Row {
  const created = isoRequired(`${pathLabel}.createdAt`, order.createdAt);
  const createdVia = workOrderCreatedVia(order, pathLabel);
  let createdBy: string | null = null;
  if (order.createdBy === "public") {
    createdBy = null;
  } else if (order.createdBy == null) {
    if (createdVia === "user") fail(`${pathLabel}.createdBy`, "created_via=user exige createdBy");
  } else {
    createdBy = requiredText(`${pathLabel}.createdBy`, order.createdBy);
  }
  if (createdVia === "user" && !createdBy) fail(`${pathLabel}.createdBy`, "created_via=user exige createdBy");
  const status = enumValue(`${pathLabel}.status`, order.status, ENUMS.workOrderStatus, "orcada");
  const deliveredAt = isoOrNull(`${pathLabel}.deliveredAt`, order.deliveredAt);
  const canceledAt = isoOrNull(`${pathLabel}.canceledAt`, order.canceledAt);
  const cancelReason = textOrNull(`${pathLabel}.cancelReason`, order.cancelReason);
  if (status === "entregue" && !deliveredAt) fail(`${pathLabel}.deliveredAt`, "status entregue exige deliveredAt");
  if (status === "cancelada") {
    if (!canceledAt) fail(`${pathLabel}.canceledAt`, "status cancelada exige canceledAt");
    if (!cancelReason || cancelReason.trim().length < 4) {
      fail(`${pathLabel}.cancelReason`, "mínimo de 4 caracteres");
    }
  }
  const total = integerValue(`${pathLabel}.totalCents`, order.totalCents, 0);
  if (total < 0) fail(`${pathLabel}.totalCents`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, order.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, order.tenantId),
    number: integerValue(`${pathLabel}.number`, order.number),
    customer_id: requiredText(`${pathLabel}.customerId`, order.customerId),
    quote_id: textOrNull(`${pathLabel}.quoteId`, order.quoteId),
    line: enumOrNull(`${pathLabel}.line`, order.line, ENUMS.serviceLine),
    site_id: textOrNull(`${pathLabel}.siteId`, order.siteId),
    contract_id: textOrNull(`${pathLabel}.contractId`, order.contractId),
    status,
    deadline: isoRequired(`${pathLabel}.deadline`, order.deadline),
    scheduled_at: isoOrNull(`${pathLabel}.scheduledAt`, order.scheduledAt),
    total_cents: total,
    notes: textOrNull(`${pathLabel}.notes`, order.notes),
    internal_notes: textOrNull(`${pathLabel}.internalNotes`, order.internalNotes),
    assignee_id: textOrNull(`${pathLabel}.assigneeId`, order.assigneeId),
    delivered_at: deliveredAt,
    canceled_at: canceledAt,
    cancel_reason: cancelReason,
    created_by: createdBy,
    created_via: createdVia,
    ...addressColumns(`${pathLabel}.address`, order.address),
    ...travelColumns(`${pathLabel}.travel`, order.travel),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, order.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(order, "deletedAt")),
  };
}

export function mapWorkOrderItemRow(
  item: WorkOrderItem,
  order: WorkOrder,
  position: number,
  pathLabel = "workOrderItem",
): Row {
  const price = integerValue(`${pathLabel}.priceCents`, item.priceCents);
  if (price < 0) fail(`${pathLabel}.priceCents`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, item.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, order.tenantId),
    work_order_id: requiredText(`${pathLabel}.workOrderId`, order.id),
    position,
    piece: requiredText(`${pathLabel}.piece`, item.piece),
    line: enumOrNull(`${pathLabel}.line`, item.line, ENUMS.serviceLine),
    services: enumArray(`${pathLabel}.services`, item.services, ENUMS.serviceCategory, []),
    equipment_id: textOrNull(`${pathLabel}.equipmentId`, item.equipmentId),
    checklist: jsonOrNull(`${pathLabel}.checklist`, item.checklist, "array"),
    measurements: jsonOrNull(`${pathLabel}.measurements`, item.measurements, "object"),
    stage: enumValue(`${pathLabel}.stage`, item.stage, ENUMS.workOrderStage, "recebido"),
    price_cents: price,
    assignee_id: textOrNull(`${pathLabel}.assigneeId`, item.assigneeId),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(item, "deletedAt")),
  };
}

export function mapStageHistoryRow(
  item: WorkOrderItem,
  history: WorkOrderItem["stageHistory"][number],
  position: number,
  tenantId: string,
  pathLabel = "stageHistory",
): Row {
  const at = isoRequired(`${pathLabel}.at`, history.at);
  const stage = enumValue(`${pathLabel}.stage`, history.stage, ENUMS.workOrderStage);
  const actorId = stageActor(history.by, `${pathLabel}.by`);
  const id = `sth_${createHash("md5").update(`${item.id}:${position}:${at}`).digest("hex")}`;
  return {
    id,
    tenant_id: tenantId,
    work_order_item_id: item.id,
    stage,
    actor_id: actorId,
    created_at: at,
  };
}

export function mapSubscriptionRow(subscription: Subscription, pathLabel = "subscription"): Row {
  return {
    id: requiredText(`${pathLabel}.id`, subscription.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, subscription.tenantId),
    plan: enumValue(`${pathLabel}.plan`, subscription.plan, ENUMS.planCode, "essencial"),
    status: enumValue(`${pathLabel}.status`, subscription.status, ENUMS.subscriptionStatus, "trial"),
    cycle_start: isoRequired(`${pathLabel}.cycleStart`, subscription.cycleStart),
    cycle_end: isoRequired(`${pathLabel}.cycleEnd`, subscription.cycleEnd),
    provider: enumValue(`${pathLabel}.provider`, subscription.provider, ENUMS.billingProvider, "manual"),
    external_id: textOrNull(`${pathLabel}.externalId`, subscription.externalId),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(subscription, "deletedAt")),
  };
}

export function mapSubscriptionInvoiceRow(
  invoice: Subscription["invoices"][number],
  subscription: Subscription,
  pathLabel = "subscriptionInvoice",
): Row {
  const amount = integerValue(`${pathLabel}.amountCents`, invoice.amountCents);
  if (amount < 0) fail(`${pathLabel}.amountCents`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, invoice.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, subscription.tenantId),
    subscription_id: requiredText(`${pathLabel}.subscriptionId`, subscription.id),
    amount_cents: amount,
    status: enumValue(`${pathLabel}.status`, invoice.status, ENUMS.invoiceStatus, "aberta"),
    due_date: isoRequired(`${pathLabel}.dueDate`, invoice.dueDate),
    paid_at: isoOrNull(`${pathLabel}.paidAt`, extra(invoice, "paidAt")),
    external_id: textOrNull(`${pathLabel}.externalId`, extra(invoice, "externalId")),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(invoice, "deletedAt")),
  };
}

export function mapPhotoRow(photo: Photo, pathLabel = "photo"): Row {
  const size = integerValue(`${pathLabel}.size`, photo.size);
  if (size < 0) fail(`${pathLabel}.size`, "não pode ser negativo");
  const parents = [photo.workOrderId, photo.quoteId, photo.equipmentId].filter((value) => value != null);
  if (parents.length !== 1) fail(pathLabel, "foto precisa de exatamente um pai");
  const checksum = textOrNull(`${pathLabel}.checksum`, extra(photo, "checksum"));
  if (checksum != null && !/^[0-9a-f]{64}$/i.test(checksum)) {
    fail(`${pathLabel}.checksum`, "esperado SHA-256 hexadecimal de 64 caracteres");
  }
  return {
    id: requiredText(`${pathLabel}.id`, photo.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, photo.tenantId),
    work_order_id: textOrNull(`${pathLabel}.workOrderId`, photo.workOrderId),
    quote_id: textOrNull(`${pathLabel}.quoteId`, photo.quoteId),
    equipment_id: textOrNull(`${pathLabel}.equipmentId`, photo.equipmentId),
    kind: enumValue(`${pathLabel}.kind`, photo.kind, ENUMS.photoKind),
    key: requiredText(`${pathLabel}.key`, photo.key),
    content_type: requiredText(`${pathLabel}.contentType`, photo.contentType),
    size,
    storage_provider: photoStorageProvider(
      photo as Photo & { storageProvider?: unknown },
      pathLabel,
    ),
    checksum,
    created_by: requiredText(`${pathLabel}.createdBy`, photo.createdBy),
    created_at: isoRequired(`${pathLabel}.createdAt`, photo.createdAt),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(photo, "deletedAt")),
  };
}

export function mapPaymentRow(payment: Payment, pathLabel = "payment"): Row {
  const amount = integerValue(`${pathLabel}.amountCents`, payment.amountCents);
  if (amount < 0) fail(`${pathLabel}.amountCents`, "não pode ser negativo");
  const status = enumValue(`${pathLabel}.status`, payment.status, ENUMS.paymentStatus, "pendente");
  const paidAt = isoOrNull(`${pathLabel}.paidAt`, payment.paidAt);
  if (status === "pago" && !paidAt) fail(`${pathLabel}.paidAt`, "status pago exige paidAt");
  return {
    id: requiredText(`${pathLabel}.id`, payment.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, payment.tenantId),
    work_order_id: requiredText(`${pathLabel}.workOrderId`, payment.workOrderId),
    amount_cents: amount,
    method: enumValue(`${pathLabel}.method`, payment.method, ENUMS.paymentMethod),
    status,
    due_date: isoRequired(`${pathLabel}.dueDate`, payment.dueDate),
    paid_at: paidAt,
    created_at: isoRequired(`${pathLabel}.createdAt`, payment.createdAt),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(payment, "deletedAt")),
  };
}

export function mapAppointmentRow(appointment: Appointment, pathLabel = "appointment"): Row {
  const startsAt = isoRequired(`${pathLabel}.startsAt`, appointment.startsAt);
  const endsAt = isoRequired(`${pathLabel}.endsAt`, appointment.endsAt);
  if (endsAt <= startsAt) fail(`${pathLabel}.endsAt`, "deve ser posterior a startsAt");
  return {
    id: requiredText(`${pathLabel}.id`, appointment.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, appointment.tenantId),
    work_order_id: requiredText(`${pathLabel}.workOrderId`, appointment.workOrderId),
    type: enumValue(`${pathLabel}.type`, appointment.type, ENUMS.appointmentType),
    starts_at: startsAt,
    ends_at: endsAt,
    assignee_id: textOrNull(`${pathLabel}.assigneeId`, appointment.assigneeId),
    contract_id: textOrNull(`${pathLabel}.contractId`, appointment.contractId),
    notes: textOrNull(`${pathLabel}.notes`, appointment.notes),
    created_at: isoRequired(`${pathLabel}.createdAt`, appointment.createdAt),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(appointment, "deletedAt")),
  };
}

export function mapMaintenanceVisitRow(visit: MaintenanceVisit, pathLabel = "maintenanceVisit"): Row {
  const period = requiredText(`${pathLabel}.periodKey`, visit.periodKey);
  if (!/^[0-9]{4}-[0-9]{2}$/.test(period)) fail(`${pathLabel}.periodKey`, "formato esperado AAAA-MM");
  return {
    id: requiredText(`${pathLabel}.id`, visit.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, visit.tenantId),
    contract_id: requiredText(`${pathLabel}.contractId`, visit.contractId),
    period_key: period,
    due_date: isoRequired(`${pathLabel}.dueDate`, visit.dueDate),
    status: enumValue(`${pathLabel}.status`, visit.status, ENUMS.maintenanceVisitStatus, "prevista"),
    work_order_id: textOrNull(`${pathLabel}.workOrderId`, visit.workOrderId),
    appointment_id: textOrNull(`${pathLabel}.appointmentId`, visit.appointmentId),
    completed_at: isoOrNull(`${pathLabel}.completedAt`, visit.completedAt),
    created_at: isoRequired(`${pathLabel}.createdAt`, visit.createdAt),
  };
}

export function mapContractInvoiceRow(invoice: ContractInvoice, pathLabel = "contractInvoice"): Row {
  const amount = integerValue(`${pathLabel}.amountCents`, invoice.amountCents);
  if (amount < 0) fail(`${pathLabel}.amountCents`, "não pode ser negativo");
  const status = enumValue(`${pathLabel}.status`, invoice.status, ENUMS.contractInvoiceStatus, "aberta");
  const paidAt = isoOrNull(`${pathLabel}.paidAt`, invoice.paidAt);
  if (status === "paga" && !paidAt) fail(`${pathLabel}.paidAt`, "status paga exige paidAt");
  return {
    id: requiredText(`${pathLabel}.id`, invoice.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, invoice.tenantId),
    contract_id: requiredText(`${pathLabel}.contractId`, invoice.contractId),
    period_key: requiredText(`${pathLabel}.periodKey`, invoice.periodKey),
    amount_cents: amount,
    due_date: isoRequired(`${pathLabel}.dueDate`, invoice.dueDate),
    status,
    paid_at: paidAt,
    created_at: isoRequired(`${pathLabel}.createdAt`, invoice.createdAt),
  };
}

export function mapStockItemRow(item: StockItem, pathLabel = "stockItem"): Row {
  const balance = numberValue(`${pathLabel}.balance`, item.balance);
  const minimum = numberValue(`${pathLabel}.minimum`, item.minimum);
  const cost = integerValue(`${pathLabel}.costCents`, item.costCents);
  if (balance < 0) fail(`${pathLabel}.balance`, "não pode ser negativo");
  if (minimum < 0) fail(`${pathLabel}.minimum`, "não pode ser negativo");
  if (cost < 0) fail(`${pathLabel}.costCents`, "não pode ser negativo");
  const category = textOrNull(`${pathLabel}.category`, item.category);
  if (category != null && !(ENUMS.stockCategory as readonly string[]).includes(category)) {
    fail(`${pathLabel}.category`, `valor "${category}" fora do enum`);
  }
  const created = isoRequired(`${pathLabel}.createdAt`, item.createdAt);
  return {
    id: requiredText(`${pathLabel}.id`, item.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, item.tenantId),
    name: requiredText(`${pathLabel}.name`, item.name),
    category,
    unit: requiredText(`${pathLabel}.unit`, item.unit),
    balance,
    minimum,
    cost_cents: cost,
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, item.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(item, "deletedAt")),
  };
}

export function mapStockMovementRow(movement: StockMovement, pathLabel = "stockMovement"): Row {
  const type = enumValue(`${pathLabel}.type`, movement.type, ENUMS.stockMovementType);
  const quantity = numberValue(`${pathLabel}.quantity`, movement.quantity);
  if (type !== "ajuste" && quantity <= 0) fail(`${pathLabel}.quantity`, "deve ser positiva fora de ajuste");
  return {
    id: requiredText(`${pathLabel}.id`, movement.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, movement.tenantId),
    stock_item_id: requiredText(`${pathLabel}.stockItemId`, movement.stockItemId),
    type,
    quantity,
    reason: textOrNull(`${pathLabel}.reason`, movement.reason),
    work_order_id: textOrNull(`${pathLabel}.workOrderId`, movement.workOrderId),
    equipment_id: textOrNull(`${pathLabel}.equipmentId`, movement.equipmentId),
    created_by: requiredText(`${pathLabel}.createdBy`, movement.createdBy),
    created_at: isoRequired(`${pathLabel}.createdAt`, movement.createdAt),
  };
}

export function mapExpenseRow(expense: Expense, pathLabel = "expense"): Row {
  const amount = integerValue(`${pathLabel}.amountCents`, expense.amountCents);
  if (amount < 0) fail(`${pathLabel}.amountCents`, "não pode ser negativo");
  const status = enumValue(`${pathLabel}.status`, expense.status, ENUMS.expenseStatus, "pendente");
  const paidAt = isoOrNull(`${pathLabel}.paidAt`, expense.paidAt);
  if (status === "pago" && !paidAt) fail(`${pathLabel}.paidAt`, "status pago exige paidAt");
  return {
    id: requiredText(`${pathLabel}.id`, expense.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, expense.tenantId),
    description: requiredText(`${pathLabel}.description`, expense.description),
    category: requiredText(`${pathLabel}.category`, expense.category),
    amount_cents: amount,
    due_date: isoRequired(`${pathLabel}.dueDate`, expense.dueDate),
    paid_at: paidAt,
    status,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, extra(expense, "deletedAt")),
  };
}

export function mapAuditLogRow(log: AuditLog, pathLabel = "auditLog"): Row {
  const actorId = log.actorId == null || log.actorId === "" ? null : text(`${pathLabel}.actorId`, log.actorId);
  const explicitType = extra<unknown>(log, "actorType");
  const actorType =
    explicitType == null
      ? actorTypeFor(actorId)
      : enumValue(`${pathLabel}.actorType`, explicitType, ENUMS.actorType);
  return {
    id: requiredText(`${pathLabel}.id`, log.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, log.tenantId),
    actor_type: actorType,
    actor_id: actorType === "user" ? actorId : null,
    action: requiredText(`${pathLabel}.action`, log.action),
    entity: requiredText(`${pathLabel}.entity`, log.entity),
    entity_id: requiredText(`${pathLabel}.entityId`, log.entityId),
    before: jsonOrNull(`${pathLabel}.before`, log.before),
    after: jsonOrNull(`${pathLabel}.after`, log.after),
    created_at: isoRequired(`${pathLabel}.createdAt`, log.createdAt),
  };
}

// ---------------------------------------------------------------------------
// Montagem por tenant
// ---------------------------------------------------------------------------

export function buildTenantRows(db: DatabaseShape, tenantId: string): Record<TableName, Row[]> {
  const tenant = db.tenants.find((entry) => entry.id === tenantId);
  if (!tenant) throw new Error(`tenant ${tenantId} não existe no snapshot`);

  const empty = () =>
    Object.fromEntries(TABLE_ORDER.map((table) => [table, [] as Row[]])) as Record<TableName, Row[]>;
  const rows = empty();
  const filter = <T extends { tenantId: string }>(collection: T[] | undefined) =>
    (collection ?? []).filter((row) => row.tenantId === tenantId);

  rows.tenants.push(mapTenant(tenant, `tenants[${tenantId}]`));
  rows.users = filter(db.users).map((row, index) => mapUser(row, `users[${index}]`));
  rows.customers = filter(db.customers).map((row, index) => mapCustomer(row, `customers[${index}]`));
  rows.sites = filter(db.sites).map((row, index) => mapSite(row, `sites[${index}]`));
  rows.equipment = filter(db.equipment).map((row, index) => mapEquipment(row, `equipment[${index}]`));
  rows.service_catalog = filter(db.catalog).map((row, index) => mapCatalog(row, `catalog[${index}]`));
  rows.maintenance_contracts = filter(db.maintenanceContracts).map((row, index) =>
    mapMaintenanceContract(row, `maintenanceContracts[${index}]`),
  );
  rows.maintenance_contract_equipment = filter(db.maintenanceContractEquipment).map((row, index) =>
    mapMaintenanceContractEquipment(row, `maintenanceContractEquipment[${index}]`),
  );

  for (const [index, quote] of filter(db.quotes).entries()) {
    rows.quotes.push(mapQuoteRow(quote, `quotes[${index}]`));
    for (const [itemIndex, item] of (quote.items ?? []).entries()) {
      rows.quote_items.push(
        mapQuoteItemRow(item, quote, itemIndex, `quotes[${index}].items[${itemIndex}]`),
      );
    }
  }

  for (const [index, order] of filter(db.workOrders).entries()) {
    rows.work_orders.push(mapWorkOrderRow(order, `workOrders[${index}]`));
    for (const [itemIndex, item] of (order.items ?? []).entries()) {
      const pathLabel = `workOrders[${index}].items[${itemIndex}]`;
      rows.work_order_items.push(mapWorkOrderItemRow(item, order, itemIndex, pathLabel));
      for (const [historyIndex, history] of (item.stageHistory ?? []).entries()) {
        rows.work_order_stage_history.push(
          mapStageHistoryRow(
            item,
            history,
            historyIndex,
            order.tenantId,
            `${pathLabel}.stageHistory[${historyIndex}]`,
          ),
        );
      }
    }
  }

  for (const [index, subscription] of filter(db.subscriptions).entries()) {
    rows.subscriptions.push(mapSubscriptionRow(subscription, `subscriptions[${index}]`));
    for (const [invoiceIndex, invoice] of (subscription.invoices ?? []).entries()) {
      rows.subscription_invoices.push(
        mapSubscriptionInvoiceRow(
          invoice,
          subscription,
          `subscriptions[${index}].invoices[${invoiceIndex}]`,
        ),
      );
    }
  }

  rows.photos = filter(db.photos).map((row, index) => mapPhotoRow(row, `photos[${index}]`));
  rows.payments = filter(db.payments).map((row, index) => mapPaymentRow(row, `payments[${index}]`));
  rows.appointments = filter(db.appointments).map((row, index) =>
    mapAppointmentRow(row, `appointments[${index}]`),
  );
  rows.maintenance_visits = filter(db.maintenanceVisits).map((row, index) =>
    mapMaintenanceVisitRow(row, `maintenanceVisits[${index}]`),
  );
  rows.contract_invoices = filter(db.contractInvoices).map((row, index) =>
    mapContractInvoiceRow(row, `contractInvoices[${index}]`),
  );
  rows.stock_items = filter(db.stockItems).map((row, index) => mapStockItemRow(row, `stockItems[${index}]`));
  rows.stock_movements = filter(db.stockMovements).map((row, index) =>
    mapStockMovementRow(row, `stockMovements[${index}]`),
  );
  rows.expenses = filter(db.expenses).map((row, index) => mapExpenseRow(row, `expenses[${index}]`));
  rows.audit_logs = filter(db.auditLogs).map((row, index) => mapAuditLogRow(row, `auditLogs[${index}]`));

  return rows;
}

export function rowKey(table: TableName, row: Row): string {
  const spec = TABLE_SPECS[table];
  return spec.conflict.map((column) => String(row[column] ?? "")).join("\u0000");
}

/** JSON determinístico: mesma linha gera sempre a mesma string. */
export function stableStringify(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
