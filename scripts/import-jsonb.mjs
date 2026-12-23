#!/usr/bin/env node
/**
 * Importador idempotente do backup jsonb (DatabaseShape) para a 0002 relacional.
 *
 * Lê um backup `lavo-state-*.json`, valida shape/versão, mapeia o §1.3 do
 * MIGRACAO-BANCO.md e faz upsert nas 24 tabelas de negócio + `lavo_state_tenant`.
 * O conjunto selecionado roda em uma transação única; `--reset-data` e o import
 * entram na mesma transação (falha = rollback total).
 *
 * O checksum é canônico: o mesmo `buildTenantView` alimenta a origem e o banco
 * (via `app_tenant_snapshot()` como `lavo_app`, com `app.tenant_id`). Arrays
 * ordenados por chave estável, chaves JSON ordenadas, null/undefined
 * normalizados. Divergência mostra caminho + hash curto, nunca valores/PII.
 *
 * Uso:
 *   node scripts/import-jsonb.mjs --dry-run
 *   node scripts/import-jsonb.mjs --file .data/backups/lavo-state-....json
 *   node scripts/import-jsonb.mjs --reset-data --mirror
 *   node scripts/import-jsonb.mjs --verify
 *   node scripts/import-jsonb.mjs --tenant tnt_nimbus --verify
 *
 * Variáveis:
 *   LAVO_STAGE_DATABASE_URL  obrigatória fora de --dry-run.
 *   LAVO_STAGE_SCHEMA        padrão `public`.
 *   LAVO_STAGE_SSL           `disable` para Postgres local sem TLS.
 *
 * Segurança:
 *   * nunca imprime URL/senha (só host:porta/banco);
 *   * recusa host remoto sem `--allow-remote`;
 *   * `--reset-data` só em host local, schema public/lavo_*, banco *staging/test*;
 *   * não roda DDL: a 0002 precisa estar aplicada.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import {
  decryptJsonBackup,
  isEncryptedJsonBackup,
  loadBackupKey,
} from "./lib/backup-crypto.mjs";

const { Client } = pg;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const BACKUP_DIR = path.join(ROOT, ".data", "backups");

export const COLLECTIONS = [
  "tenants",
  "users",
  "customers",
  "sites",
  "equipment",
  "catalog",
  "quotes",
  "workOrders",
  "maintenanceContracts",
  "maintenanceContractEquipment",
  "maintenanceVisits",
  "contractInvoices",
  "photos",
  "payments",
  "appointments",
  "stockItems",
  "stockMovements",
  "expenses",
  "subscriptions",
  "auditLogs",
];

const BUSINESS_TABLES = [
  "tenants",
  "users",
  "subscriptions",
  "subscription_invoices",
  "customers",
  "sites",
  "equipment",
  "service_catalog",
  "quotes",
  "quote_items",
  "work_orders",
  "work_order_items",
  "work_order_stage_history",
  "maintenance_contracts",
  "maintenance_contract_equipment",
  "maintenance_visits",
  "contract_invoices",
  "photos",
  "payments",
  "appointments",
  "stock_items",
  "stock_movements",
  "expenses",
  "audit_logs",
];

const ENUMS = {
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
};

const ADDRESS_COLUMNS = [
  "address_cep",
  "address_street",
  "address_number",
  "address_complement",
  "address_district",
  "address_city",
  "address_state",
  "address_latitude",
  "address_longitude",
];

const TRAVEL_COLUMNS = [
  "travel_origin_label",
  "travel_destination_label",
  "travel_distance_km",
  "travel_billable_km",
  "travel_rate_cents_per_km",
  "travel_total_cents",
  "travel_round_trip",
];

const TABLE_SPECS = {
  tenants: {
    table: "tenants",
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
};

/** Ordem de FK: pais antes de filhas. */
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
];

// ---------------------------------------------------------------------------
// Utilidades de validação e normalização
// ---------------------------------------------------------------------------

function fail(pathLabel, message) {
  throw new Error(`${pathLabel}: ${message}`);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(pathLabel, value) {
  if (typeof value !== "string") fail(pathLabel, "esperado texto");
  return value;
}

function requiredText(pathLabel, value) {
  const valueText = text(pathLabel, value);
  if (valueText.trim() === "") fail(pathLabel, "texto vazio");
  return valueText;
}

function textOrNull(pathLabel, value) {
  if (value == null) return null;
  return text(pathLabel, value);
}

function textDefault(pathLabel, value, fallback = "") {
  if (value == null) return fallback;
  return text(pathLabel, value);
}

function emailValue(pathLabel, value) {
  const normalized = requiredText(pathLabel, value).trim().toLowerCase();
  return normalized;
}

function booleanValue(pathLabel, value, fallback) {
  if (value == null) {
    if (fallback === undefined) fail(pathLabel, "booleano obrigatório");
    return fallback;
  }
  if (typeof value !== "boolean") fail(pathLabel, "esperado booleano");
  return value;
}

function integerValue(pathLabel, value, fallback) {
  if (value == null) {
    if (fallback === undefined) fail(pathLabel, "inteiro obrigatório");
    return fallback;
  }
  if (typeof value !== "number" || !Number.isInteger(value)) {
    fail(pathLabel, "esperado inteiro");
  }
  return value;
}

function numberValue(pathLabel, value, fallback) {
  if (value == null) {
    if (fallback === undefined) fail(pathLabel, "número obrigatório");
    return fallback;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(pathLabel, "esperado número finito");
  }
  return value;
}

function enumValue(pathLabel, value, allowed, fallback) {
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

function enumOrNull(pathLabel, value, allowed) {
  if (value == null || value === "") return null;
  return enumValue(pathLabel, value, allowed);
}

function enumArray(pathLabel, value, allowed, fallback = []) {
  if (value == null) return [...fallback];
  if (!Array.isArray(value)) fail(pathLabel, "esperado array");
  return value.map((entry, index) => enumValue(`${pathLabel}[${index}]`, entry, allowed));
}

function isoOrNull(pathLabel, value) {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) fail(pathLabel, "data inválida");
  return date.toISOString();
}

function isoRequired(pathLabel, value) {
  const iso = isoOrNull(pathLabel, value);
  if (!iso) fail(pathLabel, "data obrigatória");
  return iso;
}

function jsonOrNull(pathLabel, value, kind = "any") {
  if (value == null) return null;
  if (kind === "array" && !Array.isArray(value)) fail(pathLabel, "esperado array JSON");
  if (kind === "object" && !isObject(value)) fail(pathLabel, "esperado objeto JSON");
  try {
    JSON.stringify(value);
  } catch {
    fail(pathLabel, "JSON não serializável");
  }
  return value;
}

function addressColumns(pathLabel, address) {
  const out = Object.fromEntries(ADDRESS_COLUMNS.map((column) => [column, null]));
  if (address == null) return out;
  if (!isObject(address)) fail(pathLabel, "endereço deve ser objeto");

  const state = textOrNull(`${pathLabel}.state`, address.state);
  if (state != null && state.trim().length > 2) {
    fail(`${pathLabel}.state`, "UF deve ter no máximo 2 caracteres");
  }

  out.address_cep = textOrNull(`${pathLabel}.cep`, address.cep);
  out.address_street = textOrNull(`${pathLabel}.street`, address.street);
  out.address_number = textOrNull(`${pathLabel}.number`, address.number);
  out.address_complement = textOrNull(`${pathLabel}.complement`, address.complement);
  out.address_district = textOrNull(`${pathLabel}.district`, address.district);
  out.address_city = textOrNull(`${pathLabel}.city`, address.city);
  out.address_state = state == null || state.trim() === "" ? null : state.trim();
  out.address_latitude = address.latitude == null ? null : numberValue(`${pathLabel}.latitude`, address.latitude);
  out.address_longitude = address.longitude == null ? null : numberValue(`${pathLabel}.longitude`, address.longitude);
  return out;
}

function addressView(row) {
  if (row.address_cep == null) return null;
  return {
    cep: row.address_cep,
    street: row.address_street,
    number: row.address_number,
    complement: row.address_complement,
    district: row.address_district,
    city: row.address_city,
    state: row.address_state,
    latitude: row.address_latitude,
    longitude: row.address_longitude,
  };
}

function travelColumns(pathLabel, travel) {
  const out = Object.fromEntries(TRAVEL_COLUMNS.map((column) => [column, null]));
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

function travelView(row) {
  if (row.travel_total_cents == null) return null;
  return {
    originLabel: row.travel_origin_label,
    destinationLabel: row.travel_destination_label,
    distanceKm: row.travel_distance_km,
    billableKm: row.travel_billable_km,
    rateCentsPerKm: row.travel_rate_cents_per_km,
    totalCents: row.travel_total_cents,
    roundTrip: row.travel_round_trip,
  };
}

function actorTypeFor(actorId) {
  if (actorId == null || actorId === "") return "system";
  if (actorId === "public") return "public";
  return "user";
}

function stageActor(by, pathLabel) {
  if (by === "public") return null;
  return requiredText(pathLabel, by);
}

function photoStorageProvider(photo, pathLabel) {
  if (photo.storageProvider != null) {
    return enumValue(`${pathLabel}.storageProvider`, photo.storageProvider, ENUMS.storageProvider);
  }
  const key = text(`${pathLabel}.key`, photo.key);
  return key.startsWith("seed/") ? "seed" : "local";
}

function workOrderCreatedVia(order, pathLabel) {
  const explicit = order.createdVia == null ? null : enumValue(`${pathLabel}.createdVia`, order.createdVia, ["user", "public", "system"]);
  if (explicit) return explicit;
  if (order.createdBy === "public") return "public";
  if (order.createdBy == null) fail(`${pathLabel}.createdBy`, "createdBy obrigatório fora do ator public");
  return "user";
}

// ---------------------------------------------------------------------------
// Mapeamento DatabaseShape -> colunas
// ---------------------------------------------------------------------------

export function mapTenant(tenant, pathLabel = "tenant") {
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
    technical_responsible_name: textOrNull(`${pathLabel}.technicalResponsibleName`, tenant.technicalResponsibleName),
    technical_responsible_document: textOrNull(
      `${pathLabel}.technicalResponsibleDocument`,
      tenant.technicalResponsibleDocument,
    ),
    art_number: textOrNull(`${pathLabel}.artNumber`, tenant.artNumber),
    created_at: created,
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, tenant.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, tenant.deletedAt),
  };
}

export function mapUser(user, pathLabel = "user") {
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
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, user.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, user.deletedAt),
  };
}

export function mapCustomer(customer, pathLabel = "customer") {
  const consent = customer.consent ?? {};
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

export function mapSite(site, pathLabel = "site") {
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

export function mapEquipment(equipment, pathLabel = "equipment") {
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

export function mapCatalog(item, pathLabel = "catalog") {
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
    updated_at: isoOrNull(`${pathLabel}.updatedAt`, item.updatedAt) ?? created,
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, item.deletedAt),
  };
}

export function mapMaintenanceContract(contract, pathLabel = "maintenanceContract") {
  const start = isoRequired(`${pathLabel}.startDate`, contract.startDate);
  const end = isoOrNull(`${pathLabel}.endDate`, contract.endDate);
  if (end && end < start) fail(`${pathLabel}.endDate`, "deve ser posterior a startDate");
  const created = isoRequired(`${pathLabel}.createdAt`, contract.createdAt);
  const monthly = contract.monthlyValueCents == null ? null : integerValue(`${pathLabel}.monthlyValueCents`, contract.monthlyValueCents);
  const perVisit = contract.perVisitValueCents == null ? null : integerValue(`${pathLabel}.perVisitValueCents`, contract.perVisitValueCents);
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

export function mapMaintenanceContractEquipment(row, pathLabel = "maintenanceContractEquipment") {
  return {
    contract_id: requiredText(`${pathLabel}.contractId`, row.contractId),
    equipment_id: requiredText(`${pathLabel}.equipmentId`, row.equipmentId),
    tenant_id: requiredText(`${pathLabel}.tenantId`, row.tenantId),
    created_at: isoRequired(`${pathLabel}.createdAt`, row.createdAt),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, row.deletedAt),
  };
}

export function mapQuoteRow(quote, pathLabel = "quote") {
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, quote.deletedAt),
  };
}

export function mapQuoteItemRow(item, quote, position, pathLabel = "quoteItem") {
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, item.deletedAt),
  };
}

export function mapWorkOrderRow(order, pathLabel = "workOrder") {
  const created = isoRequired(`${pathLabel}.createdAt`, order.createdAt);
  const createdVia = workOrderCreatedVia(order, pathLabel);
  let createdBy = null;
  if (order.createdBy === "public") {
    createdBy = null;
  } else if (order.createdBy == null) {
    if (createdVia === "user") fail(`${pathLabel}.createdBy`, "created_via=user exige createdBy");
    createdBy = null;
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
    if (!cancelReason || cancelReason.trim().length < 4) fail(`${pathLabel}.cancelReason`, "mínimo de 4 caracteres");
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, order.deletedAt),
  };
}

export function mapWorkOrderItemRow(item, order, position, pathLabel = "workOrderItem") {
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, item.deletedAt),
  };
}

export function mapStageHistoryRow(item, history, position, tenantId, pathLabel = "stageHistory") {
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

export function mapSubscriptionRow(subscription, pathLabel = "subscription") {
  return {
    id: requiredText(`${pathLabel}.id`, subscription.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, subscription.tenantId),
    plan: enumValue(`${pathLabel}.plan`, subscription.plan, ENUMS.planCode, "essencial"),
    status: enumValue(`${pathLabel}.status`, subscription.status, ENUMS.subscriptionStatus, "trial"),
    cycle_start: isoRequired(`${pathLabel}.cycleStart`, subscription.cycleStart),
    cycle_end: isoRequired(`${pathLabel}.cycleEnd`, subscription.cycleEnd),
    provider: enumValue(`${pathLabel}.provider`, subscription.provider, ENUMS.billingProvider, "manual"),
    external_id: textOrNull(`${pathLabel}.externalId`, subscription.externalId),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, subscription.deletedAt),
  };
}

export function mapSubscriptionInvoiceRow(invoice, subscription, pathLabel = "subscriptionInvoice") {
  const amount = integerValue(`${pathLabel}.amountCents`, invoice.amountCents);
  if (amount < 0) fail(`${pathLabel}.amountCents`, "não pode ser negativo");
  return {
    id: requiredText(`${pathLabel}.id`, invoice.id),
    tenant_id: requiredText(`${pathLabel}.tenantId`, subscription.tenantId),
    subscription_id: requiredText(`${pathLabel}.subscriptionId`, subscription.id),
    amount_cents: amount,
    status: enumValue(`${pathLabel}.status`, invoice.status, ENUMS.invoiceStatus, "aberta"),
    due_date: isoRequired(`${pathLabel}.dueDate`, invoice.dueDate),
    paid_at: isoOrNull(`${pathLabel}.paidAt`, invoice.paidAt),
    external_id: textOrNull(`${pathLabel}.externalId`, invoice.externalId),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, invoice.deletedAt),
  };
}

export function mapPhotoRow(photo, pathLabel = "photo") {
  const size = integerValue(`${pathLabel}.size`, photo.size);
  if (size < 0) fail(`${pathLabel}.size`, "não pode ser negativo");
  const parents = [photo.workOrderId, photo.quoteId, photo.equipmentId].filter((value) => value != null);
  if (parents.length !== 1) fail(pathLabel, "foto precisa de exatamente um pai");
  const checksum = textOrNull(`${pathLabel}.checksum`, photo.checksum);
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
    storage_provider: photoStorageProvider(photo, pathLabel),
    checksum,
    created_by: requiredText(`${pathLabel}.createdBy`, photo.createdBy),
    created_at: isoRequired(`${pathLabel}.createdAt`, photo.createdAt),
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, photo.deletedAt),
  };
}

export function mapPaymentRow(payment, pathLabel = "payment") {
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, payment.deletedAt),
  };
}

export function mapAppointmentRow(appointment, pathLabel = "appointment") {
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, appointment.deletedAt),
  };
}

export function mapMaintenanceVisitRow(visit, pathLabel = "maintenanceVisit") {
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

export function mapContractInvoiceRow(invoice, pathLabel = "contractInvoice") {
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

export function mapStockItemRow(item, pathLabel = "stockItem") {
  const balance = numberValue(`${pathLabel}.balance`, item.balance);
  const minimum = numberValue(`${pathLabel}.minimum`, item.minimum);
  const cost = integerValue(`${pathLabel}.costCents`, item.costCents);
  if (balance < 0) fail(`${pathLabel}.balance`, "não pode ser negativo");
  if (minimum < 0) fail(`${pathLabel}.minimum`, "não pode ser negativo");
  if (cost < 0) fail(`${pathLabel}.costCents`, "não pode ser negativo");
  const category = textOrNull(`${pathLabel}.category`, item.category);
  if (category != null && !ENUMS.stockCategory.includes(category)) {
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, item.deletedAt),
  };
}

export function mapStockMovementRow(movement, pathLabel = "stockMovement") {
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

export function mapExpenseRow(expense, pathLabel = "expense") {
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
    deleted_at: isoOrNull(`${pathLabel}.deletedAt`, expense.deletedAt),
  };
}

export function mapAuditLogRow(log, pathLabel = "auditLog") {
  const actorId = log.actorId == null || log.actorId === "" ? null : text(`${pathLabel}.actorId`, log.actorId);
  const actorType = actorTypeFor(actorId);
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
// Validação do backup
// ---------------------------------------------------------------------------

function duplicates(rows, key, label) {
  const seen = new Map();
  for (const [index, row] of rows.entries()) {
    const value = key(row);
    if (value == null || value === "") continue;
    if (!seen.has(value)) seen.set(value, []);
    seen.get(value).push(index);
  }
  const dups = [...seen.entries()].filter(([, indexes]) => indexes.length > 1);
  if (dups.length) {
    const [value, indexes] = dups[0];
    fail(label, `valor duplicado "${value}" nos índices ${indexes.join(", ")}`);
  }
}

export function validateDatabase(database) {
  if (!isObject(database)) fail("backup", "raiz deve ser objeto");
  if (database.version !== 2 && database.version !== 3) {
    fail("backup.version", `versão ${database.version} não suportada (esperado 2 ou 3)`);
  }
  if (!Array.isArray(database.tenants) || database.tenants.length === 0) {
    fail("backup.tenants", "array de tenants vazio ou ausente");
  }
  for (const collection of COLLECTIONS) {
    if (database[collection] !== undefined && !Array.isArray(database[collection])) {
      fail(`backup.${collection}`, "esperado array");
    }
    if (database[collection] === undefined) database[collection] = [];
  }

  const tenantIds = new Set(database.tenants.map((tenant, index) => {
    const id = requiredText(`tenants[${index}].id`, tenant.id);
    return id;
  }));
  if (tenantIds.size !== database.tenants.length) fail("backup.tenants", "id de tenant duplicado");
  duplicates(database.tenants, (tenant) => tenant.document, "backup.tenants.document");

  for (const collection of COLLECTIONS.filter((name) => name !== "tenants")) {
    for (const [index, row] of (database[collection] ?? []).entries()) {
      if (!isObject(row)) fail(`${collection}[${index}]`, "linha deve ser objeto");
      if (row.tenantId == null || !tenantIds.has(row.tenantId)) {
        fail(`${collection}[${index}].tenantId`, `tenant inexistente: ${String(row.tenantId)}`);
      }
    }
  }

  const idCollections = [
    "users",
    "customers",
    "sites",
    "equipment",
    "catalog",
    "quotes",
    "workOrders",
    "maintenanceContracts",
    "maintenanceVisits",
    "contractInvoices",
    "photos",
    "payments",
    "appointments",
    "stockItems",
    "stockMovements",
    "expenses",
    "subscriptions",
    "auditLogs",
  ];
  for (const collection of idCollections) {
    for (const [index, row] of (database[collection] ?? []).entries()) {
      requiredText(`${collection}[${index}].id`, row.id);
    }
    duplicates(database[collection] ?? [], (row) => row.id, `backup.${collection}.id`);
  }

  duplicates(database.users, (user) => user.email?.toLowerCase(), "backup.users.email");
  duplicates(database.customers, (customer) => {
    const document = customer.document ?? "";
    return document === "" ? null : `${customer.tenantId}|${document}`;
  }, "backup.customers.document");
  duplicates(database.quotes, (quote) => `${quote.tenantId}|${quote.number}`, "backup.quotes.number");
  duplicates(database.workOrders, (order) => `${order.tenantId}|${order.number}`, "backup.workOrders.number");
  duplicates(database.maintenanceContracts, (contract) => `${contract.tenantId}|${contract.code}`, "backup.maintenanceContracts.code");
  duplicates(database.stockItems, (item) => `${item.tenantId}|${item.name}|${item.unit}`, "backup.stockItems.name/unit");
  duplicates(database.equipment, (equipment) => {
    const tag = equipment.tag ?? "";
    return tag === "" ? null : `${equipment.tenantId}|${tag}`;
  }, "backup.equipment.tag");
  duplicates(database.subscriptions, (subscription) => subscription.tenantId, "backup.subscriptions.tenantId");
  duplicates(database.photos, (photo) => photo.key, "backup.photos.key");
  duplicates(
    database.subscriptions.flatMap((subscription) => subscription.invoices ?? []),
    (invoice) => invoice.id,
    "backup.subscriptionInvoices.id",
  );
  duplicates(
    database.quotes.flatMap((quote) => quote.items ?? []),
    (item) => item.id,
    "backup.quoteItems.id",
  );
  duplicates(
    database.workOrders.flatMap((order) => order.items ?? []),
    (item) => item.id,
    "backup.workOrderItems.id",
  );
  duplicates(
    database.sites.filter((site) => site.isPrimary && !site.deletedAt),
    (site) => `${site.tenantId}|${site.customerId}`,
    "backup.sites.primary",
  );
  duplicates(
    database.maintenanceContractEquipment,
    (row) => `${row.contractId}|${row.equipmentId}`,
    "backup.maintenanceContractEquipment",
  );
}

// ---------------------------------------------------------------------------
// Linhas por tenant + view canônica
// ---------------------------------------------------------------------------

export function buildRows(database, tenantId) {
  const tenant = database.tenants.find((entry) => entry.id === tenantId);
  if (!tenant) fail("tenant", `tenant ${tenantId} não existe no backup`);

  const rows = Object.fromEntries(TABLE_ORDER.map((table) => [table, []]));
  rows.tenants.push(mapTenant(tenant, `tenants[${tenantId}]`));

  const filter = (collection) => (database[collection] ?? []).filter((row) => row.tenantId === tenantId);

  rows.users = filter("users").map((row, index) => mapUser(row, `users[${index}]`));
  rows.customers = filter("customers").map((row, index) => mapCustomer(row, `customers[${index}]`));
  rows.sites = filter("sites").map((row, index) => mapSite(row, `sites[${index}]`));
  rows.equipment = filter("equipment").map((row, index) => mapEquipment(row, `equipment[${index}]`));
  rows.service_catalog = filter("catalog").map((row, index) => mapCatalog(row, `catalog[${index}]`));
  rows.maintenance_contracts = filter("maintenanceContracts").map((row, index) =>
    mapMaintenanceContract(row, `maintenanceContracts[${index}]`),
  );
  rows.maintenance_contract_equipment = filter("maintenanceContractEquipment").map((row, index) =>
    mapMaintenanceContractEquipment(row, `maintenanceContractEquipment[${index}]`),
  );

  for (const [index, quote] of filter("quotes").entries()) {
    rows.quotes.push(mapQuoteRow(quote, `quotes[${index}]`));
    for (const [itemIndex, item] of (quote.items ?? []).entries()) {
      rows.quote_items.push(mapQuoteItemRow(item, quote, itemIndex, `quotes[${index}].items[${itemIndex}]`));
    }
  }

  for (const [index, order] of filter("workOrders").entries()) {
    rows.work_orders.push(mapWorkOrderRow(order, `workOrders[${index}]`));
    for (const [itemIndex, item] of (order.items ?? []).entries()) {
      const pathLabel = `workOrders[${index}].items[${itemIndex}]`;
      rows.work_order_items.push(mapWorkOrderItemRow(item, order, itemIndex, pathLabel));
      for (const [historyIndex, history] of (item.stageHistory ?? []).entries()) {
        rows.work_order_stage_history.push(
          mapStageHistoryRow(item, history, historyIndex, order.tenantId, `${pathLabel}.stageHistory[${historyIndex}]`),
        );
      }
    }
  }

  for (const [index, subscription] of filter("subscriptions").entries()) {
    rows.subscriptions.push(mapSubscriptionRow(subscription, `subscriptions[${index}]`));
    for (const [invoiceIndex, invoice] of (subscription.invoices ?? []).entries()) {
      rows.subscription_invoices.push(
        mapSubscriptionInvoiceRow(invoice, subscription, `subscriptions[${index}].invoices[${invoiceIndex}]`),
      );
    }
  }

  rows.photos = filter("photos").map((row, index) => mapPhotoRow(row, `photos[${index}]`));
  rows.payments = filter("payments").map((row, index) => mapPaymentRow(row, `payments[${index}]`));
  rows.appointments = filter("appointments").map((row, index) => mapAppointmentRow(row, `appointments[${index}]`));
  rows.maintenance_visits = filter("maintenanceVisits").map((row, index) =>
    mapMaintenanceVisitRow(row, `maintenanceVisits[${index}]`),
  );
  rows.contract_invoices = filter("contractInvoices").map((row, index) =>
    mapContractInvoiceRow(row, `contractInvoices[${index}]`),
  );
  rows.stock_items = filter("stockItems").map((row, index) => mapStockItemRow(row, `stockItems[${index}]`));
  rows.stock_movements = filter("stockMovements").map((row, index) =>
    mapStockMovementRow(row, `stockMovements[${index}]`),
  );
  rows.expenses = filter("expenses").map((row, index) => mapExpenseRow(row, `expenses[${index}]`));
  rows.audit_logs = filter("auditLogs").map((row, index) => mapAuditLogRow(row, `auditLogs[${index}]`));

  return rows;
}

function groupBy(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const value = row[key];
    if (!map.has(value)) map.set(value, []);
    map.get(value).push(row);
  }
  return map;
}

export function viewFromRows(rows) {
  const active = (list) => list.filter((row) => !row.deleted_at);
  const quoteItems = groupBy(active(rows.quote_items), "quote_id");
  const orderItems = groupBy(active(rows.work_order_items), "work_order_id");
  const stageHistory = groupBy(rows.work_order_stage_history, "work_order_item_id");
  const subscriptionInvoices = groupBy(active(rows.subscription_invoices), "subscription_id");

  return {
    tenants: active(rows.tenants).map((row) => ({
      id: row.id,
      name: row.name,
      document: row.document,
      phone: row.phone,
      email: row.email,
      plan: row.plan,
      logoUrl: row.logo_url,
      segments: row.segments,
      onboardingCompleted: row.onboarding_completed,
      technicalResponsibleName: row.technical_responsible_name,
      technicalResponsibleDocument: row.technical_responsible_document,
      artNumber: row.art_number,
      createdAt: row.created_at,
    })),
    users: active(rows.users).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      name: row.name,
      email: row.email,
      role: row.role,
      phone: row.phone,
      passwordHash: row.password_hash,
      active: row.active,
      sessionVersion: row.session_version,
      createdAt: row.created_at,
    })),
    customers: active(rows.customers).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      type: row.type,
      name: row.name,
      document: row.document,
      phone: row.phone,
      email: row.email,
      address: addressView(row),
      consent: {
        granted: row.consent_granted,
        at: row.consent_at,
        source: row.consent_source,
      },
      origin: row.origin,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
    })),
    sites: active(rows.sites).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      customerId: row.customer_id,
      label: row.label,
      address: addressView(row),
      accessNotes: row.access_notes,
      isPrimary: row.is_primary,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
    equipment: active(rows.equipment).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      customerId: row.customer_id,
      siteId: row.site_id,
      type: row.type,
      brand: row.brand,
      model: row.model,
      serial: row.serial,
      btu: row.btu,
      voltage: row.voltage,
      environment: row.environment,
      indoorUnit: row.indoor_unit,
      outdoorUnit: row.outdoor_unit,
      installedAt: row.installed_at,
      warrantyUntil: row.warranty_until,
      status: row.status,
      notes: row.notes,
      tag: row.tag,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
    })),
    catalog: active(rows.service_catalog).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      name: row.name,
      line: row.line,
      category: row.category,
      basePriceCents: row.base_price_cents,
      unit: row.unit,
      estimatedMinutes: row.estimated_minutes,
      active: row.active,
      createdAt: row.created_at,
    })),
    quotes: active(rows.quotes).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      number: row.number,
      customerId: row.customer_id,
      line: row.line,
      siteId: row.site_id,
      status: row.status,
      items: (quoteItems.get(row.id) ?? []).map((item) => ({
        id: item.id,
        description: item.description,
        serviceId: item.service_id,
        line: item.line,
        category: item.category,
        equipmentId: item.equipment_id,
        quantity: item.quantity,
        unitPriceCents: item.unit_price_cents,
      })),
      discountCents: row.discount_cents,
      totalCents: row.total_cents,
      validUntil: row.valid_until,
      notes: row.notes,
      travel: travelView(row),
      publicToken: row.public_token,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      sentAt: row.sent_at,
      approvedAt: row.approved_at,
      createdBy: row.created_by,
    })),
    workOrders: active(rows.work_orders).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      number: row.number,
      customerId: row.customer_id,
      quoteId: row.quote_id,
      line: row.line,
      siteId: row.site_id,
      contractId: row.contract_id,
      status: row.status,
      items: (orderItems.get(row.id) ?? []).map((item) => ({
        id: item.id,
        piece: item.piece,
        line: item.line,
        services: item.services,
        equipmentId: item.equipment_id,
        checklist: item.checklist,
        measurements: item.measurements,
        stage: item.stage,
        priceCents: item.price_cents,
        assigneeId: item.assignee_id,
        stageHistory: (stageHistory.get(item.id) ?? []).map((history) => ({
          stage: history.stage,
          at: history.created_at,
          by: history.actor_id ?? "public",
        })),
      })),
      deadline: row.deadline,
      scheduledAt: row.scheduled_at,
      address: addressView(row),
      totalCents: row.total_cents,
      travel: travelView(row),
      notes: row.notes,
      internalNotes: row.internal_notes,
      assigneeId: row.assignee_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deliveredAt: row.delivered_at,
      canceledAt: row.canceled_at,
      cancelReason: row.cancel_reason,
      createdBy: row.created_by ?? "public",
      createdVia: row.created_via,
    })),
    maintenanceContracts: active(rows.maintenance_contracts).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      customerId: row.customer_id,
      siteId: row.site_id,
      code: row.code,
      status: row.status,
      frequency: row.frequency,
      billingMode: row.billing_mode,
      startDate: row.start_date,
      endDate: row.end_date,
      monthlyValueCents: row.monthly_value_cents,
      perVisitValueCents: row.per_visit_value_cents,
      nextVisitAt: row.next_visit_at,
      assigneeId: row.assignee_id,
      pmocEnabled: row.pmoc_enabled,
      technicalResponsibleName: row.technical_responsible_name,
      technicalResponsibleDocument: row.technical_responsible_document,
      artNumber: row.art_number,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
    })),
    maintenanceContractEquipment: active(rows.maintenance_contract_equipment).map((row) => ({
      tenantId: row.tenant_id,
      contractId: row.contract_id,
      equipmentId: row.equipment_id,
      createdAt: row.created_at,
    })),
    maintenanceVisits: rows.maintenance_visits.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      contractId: row.contract_id,
      periodKey: row.period_key,
      dueDate: row.due_date,
      status: row.status,
      workOrderId: row.work_order_id,
      appointmentId: row.appointment_id,
      completedAt: row.completed_at,
      createdAt: row.created_at,
    })),
    contractInvoices: rows.contract_invoices.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      contractId: row.contract_id,
      periodKey: row.period_key,
      amountCents: row.amount_cents,
      dueDate: row.due_date,
      status: row.status,
      paidAt: row.paid_at,
      createdAt: row.created_at,
    })),
    photos: active(rows.photos).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      workOrderId: row.work_order_id,
      quoteId: row.quote_id,
      equipmentId: row.equipment_id,
      kind: row.kind,
      key: row.key,
      contentType: row.content_type,
      size: row.size,
      createdAt: row.created_at,
      createdBy: row.created_by,
      storageProvider: row.storage_provider,
      checksum: row.checksum,
    })),
    payments: active(rows.payments).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      workOrderId: row.work_order_id,
      amountCents: row.amount_cents,
      method: row.method,
      status: row.status,
      dueDate: row.due_date,
      paidAt: row.paid_at,
      createdAt: row.created_at,
    })),
    appointments: active(rows.appointments).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      workOrderId: row.work_order_id,
      type: row.type,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      assigneeId: row.assignee_id,
      contractId: row.contract_id,
      notes: row.notes,
      createdAt: row.created_at,
    })),
    stockItems: active(rows.stock_items).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      name: row.name,
      category: row.category,
      unit: row.unit,
      balance: row.balance,
      minimum: row.minimum,
      costCents: row.cost_cents,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
    stockMovements: rows.stock_movements.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      stockItemId: row.stock_item_id,
      type: row.type,
      quantity: row.quantity,
      reason: row.reason,
      workOrderId: row.work_order_id,
      equipmentId: row.equipment_id,
      createdAt: row.created_at,
      createdBy: row.created_by,
    })),
    expenses: active(rows.expenses).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      description: row.description,
      category: row.category,
      amountCents: row.amount_cents,
      dueDate: row.due_date,
      paidAt: row.paid_at,
      status: row.status,
    })),
    subscriptions: active(rows.subscriptions).map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      plan: row.plan,
      status: row.status,
      cycleStart: row.cycle_start,
      cycleEnd: row.cycle_end,
      provider: row.provider,
      externalId: row.external_id,
      invoices: (subscriptionInvoices.get(row.id) ?? []).map((invoice) => ({
        id: invoice.id,
        amountCents: invoice.amount_cents,
        status: invoice.status,
        dueDate: invoice.due_date,
      })),
    })),
    auditLogs: rows.audit_logs.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      actorId: row.actor_id,
      actorType: row.actor_type,
      action: row.action,
      entity: row.entity,
      entityId: row.entity_id,
      before: row.before,
      after: row.after,
      createdAt: row.created_at,
    })),
  };
}

export function buildTenantView(database, tenantId) {
  return viewFromRows(buildRows(database, tenantId));
}

export function buildMirrorSlice(database, tenantId) {
  const tenant = database.tenants.find((entry) => entry.id === tenantId);
  if (!tenant) fail("tenant", `tenant ${tenantId} não existe no backup`);
  const slice = {
    version: database.version,
    seededAt: database.seededAt,
    tenants: [tenant],
  };
  for (const collection of COLLECTIONS.filter((name) => name !== "tenants")) {
    slice[collection] = (database[collection] ?? []).filter((row) => row.tenantId === tenantId);
  }
  return slice;
}

export function buildDatabaseFromMirrors(rows) {
  const out = {
    version: 2,
    seededAt: "",
    tenants: [],
  };
  for (const collection of COLLECTIONS.filter((name) => name !== "tenants")) {
    out[collection] = [];
  }
  const seen = new Set();
  for (const row of rows) {
    const data = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
    if (!isObject(data)) fail("mirror", "data deve ser objeto");
    if (typeof data.version === "number") out.version = data.version;
    if (typeof data.seededAt === "string" && data.seededAt) out.seededAt = data.seededAt;
    for (const tenant of data.tenants ?? []) {
      if (seen.has(tenant.id)) fail("mirror", `tenant duplicado ${tenant.id}`);
      seen.add(tenant.id);
      out.tenants.push(tenant);
    }
    for (const collection of COLLECTIONS.filter((name) => name !== "tenants")) {
      out[collection].push(...(data[collection] ?? []));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Canonicalização, checksum e diff
// ---------------------------------------------------------------------------

function isInsideJsonBlob(pathParts) {
  return pathParts.some((part) => part === "before" || part === "after" || part === "checklist");
}

function sortKeyFor(value, pathParts) {
  if (isObject(value)) {
    if (typeof value.id === "string") return value.id;
    if (pathParts[pathParts.length - 1] === "maintenanceContractEquipment") {
      return `${value.contractId}|${value.equipmentId}`;
    }
    if (pathParts[pathParts.length - 1] === "stageHistory") {
      return `${value.at}|${value.by}|${value.stage}`;
    }
    if (pathParts[pathParts.length - 1] === "invoices") return value.id;
  }
  return JSON.stringify(value);
}

function shouldSortArray(pathParts) {
  if (isInsideJsonBlob(pathParts)) return false;
  const last = pathParts[pathParts.length - 1];
  if (last === "segments" || last === "services") return false;
  if (pathParts.length === 1) return true;
  if (last === "items" || last === "stageHistory" || last === "invoices") return true;
  return false;
}

export function canonicalize(value, pathParts = []) {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) {
    const items = value.map((entry, index) => canonicalize(entry, [...pathParts, index]));
    if (shouldSortArray(pathParts)) {
      items.sort((left, right) => {
        const leftKey = sortKeyFor(left, pathParts);
        const rightKey = sortKeyFor(right, pathParts);
        return String(leftKey).localeCompare(String(rightKey));
      });
    }
    return items;
  }
  if (isObject(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = canonicalize(value[key], [...pathParts, key]);
    }
    return out;
  }
  if (typeof value === "number" && Object.is(value, -0)) return 0;
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

export function hashCanonical(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function hashTenantView(view) {
  return hashCanonical(view);
}

function shortHash(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
}

export function diffViews(source, database, limit = 40) {
  const left = canonicalize(source);
  const right = canonicalize(database);
  const out = [];

  function walk(a, b, pathLabel) {
    if (out.length >= limit) return;
    if (a === null && b === null) return;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) {
        out.push(`${pathLabel}: tamanho ${a.length} na origem, ${b.length} no banco`);
      }
      const length = Math.min(a.length, b.length);
      for (let index = 0; index < length && out.length < limit; index += 1) {
        walk(a[index], b[index], `${pathLabel}[${index}]`);
      }
      return;
    }
    if (isObject(a) && isObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const key of [...keys].sort()) {
        if (out.length >= limit) return;
        walk(a[key], b[key], pathLabel ? `${pathLabel}.${key}` : key);
      }
      return;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      out.push(
        `${pathLabel || "<raiz>"}: origem ${a === undefined ? "<ausente>" : shortHash(a)} ` +
          `× banco ${b === undefined ? "<ausente>" : shortHash(b)}`,
      );
    }
  }

  walk(left, right, "");
  return out;
}

// ---------------------------------------------------------------------------
// SQL: upserts e leitura de snapshot
// ---------------------------------------------------------------------------

function ident(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function buildInsertSql(schema, spec) {
  const table = `${ident(schema)}.${ident(spec.table)}`;
  const columns = spec.columns.map((column) => ident(column));
  const casts = spec.jsonColumns ?? [];
  const placeholders = spec.columns.map((column, index) => {
    const cast =
      spec.arrayCasts?.[column] ?? (casts.includes(column) ? "jsonb" : null);
    return `$${index + 1}${cast ? `::${cast}` : ""}`;
  });
  const conflict = spec.conflict.map((column) => ident(column)).join(", ");

  if (spec.appendOnly) {
    return `insert into ${table} (${columns.join(", ")}) values (${placeholders.join(", ")}) on conflict (${conflict}) do nothing`;
  }

  const updates = spec.columns
    .filter((column) => !spec.conflict.includes(column))
    .map((column) => `${ident(column)} = excluded.${ident(column)}`)
    .join(", ");
  if (!updates) {
    return `insert into ${table} (${columns.join(", ")}) values (${placeholders.join(", ")}) on conflict (${conflict}) do nothing`;
  }

  const target = spec.columns.map((column) => `${ident(spec.table)}.${ident(column)}`).join(", ");
  const excluded = spec.columns.map((column) => `excluded.${ident(column)}`).join(", ");
  return (
    `insert into ${table} (${columns.join(", ")}) values (${placeholders.join(", ")}) ` +
    `on conflict (${conflict}) do update set ${updates} ` +
    `where (${target}) is distinct from (${excluded})`
  );
}

function rowValues(spec, row) {
  return spec.columns.map((column) => {
    const value = row[column] ?? null;
    if (spec.jsonColumns?.includes(column) && value != null) {
      return JSON.stringify(value);
    }
    return value;
  });
}

async function insertRow(client, schema, spec, row) {
  const sql = buildInsertSql(schema, spec);
  await client.query(sql, rowValues(spec, row));
}

export async function truncateData(client, schema) {
  const tables = [...TABLE_ORDER.map((table) => TABLE_SPECS[table].table), "lavo_state_tenant"];
  const list = tables.map((table) => `${ident(schema)}.${ident(table)}`).join(", ");
  await client.query(`truncate table ${list} cascade`);
}

async function setMigrator(client, schema) {
  await client.query(`set local search_path to ${ident(schema)}`);
  await client.query("set local role lavo_migrator");
}

async function setApp(client, tenantId, schema) {
  await client.query(`set local search_path to ${ident(schema)}`);
  await client.query("set local role lavo_app");
  await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
}

async function withTransaction(client, fn) {
  await client.query("begin");
  try {
    const result = await fn();
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  }
}

function countRows(rows) {
  return Object.fromEntries(TABLE_ORDER.map((table) => [table, rows[table].length]));
}

function addCounts(target, source) {
  for (const [table, count] of Object.entries(source)) {
    target[table] = (target[table] ?? 0) + count;
  }
  return target;
}

async function upsertMirror(client, schema, database, tenantId) {
  const slice = buildMirrorSlice(database, tenantId);
  await client.query(
    `insert into ${ident(schema)}.${ident("lavo_state_tenant")} (tenant_id, data, updated_at)
     values ($1, $2::jsonb, now())
     on conflict (tenant_id) do update
     set data = excluded.data, updated_at = now()
     where ${ident("lavo_state_tenant")}.${ident("data")} is distinct from excluded.${ident("data")}`,
    [tenantId, JSON.stringify(slice)],
  );
}

async function insertRun(client, schema, sourceSha256, counts, notes) {
  const runId = `run_${Date.now()}_${randomUUID().slice(0, 8)}`;
  await client.query(
    `insert into ${ident(schema)}.${ident("lavo_migration_runs")}
       (id, started_at, finished_at, source_sha256, counts, status, notes)
     values ($1, now(), now(), $2, $3::jsonb, 'ok', $4)`,
    [runId, sourceSha256, JSON.stringify(counts), notes],
  );
  return runId;
}

export async function importDatabase({
  client,
  schema,
  database,
  tenantIds = null,
  mirror = false,
  reset = false,
  sourceSha256 = null,
  notes = null,
}) {
  validateDatabase(database);
  const selected = tenantIds ?? database.tenants.map((tenant) => tenant.id);
  if (!selected.length) fail("tenant", "nenhum tenant selecionado");
  const plans = selected.map((tenantId) => {
    const rows = buildRows(database, tenantId);
    return { tenantId, rows, counts: countRows(rows), mirror: mirror ? buildMirrorSlice(database, tenantId) : null };
  });
  const counts = plans.reduce((total, plan) => addCounts(total, plan.counts), {});
  const sha = sourceSha256 ?? createHash("sha256").update(JSON.stringify(database)).digest("hex");

  return withTransaction(client, async () => {
    await setMigrator(client, schema);
    if (reset) await truncateData(client, schema);

    for (const plan of plans) {
      for (const table of TABLE_ORDER) {
        const spec = TABLE_SPECS[table];
        for (const row of plan.rows[table]) {
          try {
            await insertRow(client, schema, spec, row);
          } catch (error) {
            error.message = `${table}${row.id ? `[${row.id}]` : ""}: ${error.message}`;
            throw error;
          }
        }
      }
      if (mirror && plan.mirror) {
        await upsertMirror(client, schema, database, plan.tenantId);
      }
    }

    const runId = await insertRun(
      client,
      schema,
      sha,
      counts,
      notes ?? `tenants=${selected.length}; mirror=${mirror ? "on" : "off"}; reset=${reset ? "on" : "off"}`,
    );

    // Checksum canônico DENTRO da transação: divergência reverte tudo (dados,
    // espelho e registro da execução) antes do commit. Nunca sobra import parcial.
    for (const plan of plans) {
      await client.query("set local role lavo_migrator");
      const sourceHash = hashTenantView(buildTenantView(database, plan.tenantId));
      const dbHash = hashTenantView(await readSnapshotInTransaction(client, schema, plan.tenantId));
      if (sourceHash !== dbHash) {
        throw new Error(
          `checksum pós-import divergente para ${plan.tenantId}; transação revertida ` +
            `(origem=${sourceHash.slice(0, 12)} banco=${dbHash.slice(0, 12)})`,
        );
      }
    }

    return { counts, tenantIds: selected, runId, sourceSha256: sha };
  });
}

export async function resetStaging({ client, schema }) {
  return withTransaction(client, async () => {
    await setMigrator(client, schema);
    await truncateData(client, schema);
  });
}

function pickCollections(snapshot) {
  const out = {};
  for (const collection of COLLECTIONS) {
    out[collection] = snapshot?.[collection] ?? [];
  }
  return out;
}

async function readSnapshotInTransaction(client, schema, tenantId) {
  await setApp(client, tenantId, schema);
  const { rows } = await client.query(`select ${ident(schema)}.app_tenant_snapshot() as data`);
  return pickCollections(rows[0]?.data ?? {});
}

async function readTenantSnapshot(client, schema, tenantId) {
  return withTransaction(client, () => readSnapshotInTransaction(client, schema, tenantId));
}

export async function verifyTenant({ client, schema, database, tenantId }) {
  const view = buildTenantView(database, tenantId);
  const dbView = await readTenantSnapshot(client, schema, tenantId);
  const sourceHash = hashTenantView(view);
  const dbHash = hashTenantView(dbView);
  const diffs = sourceHash === dbHash ? [] : diffViews(view, dbView);
  return {
    tenantId,
    sourceHash,
    dbHash,
    ok: sourceHash === dbHash,
    diffs,
    counts: countRows(buildRows(database, tenantId)),
  };
}

export async function verifyDatabase({ client, schema, database, tenantIds = null }) {
  validateDatabase(database);
  const selected = tenantIds ?? database.tenants.map((tenant) => tenant.id);
  const results = [];
  for (const tenantId of selected) {
    results.push(await verifyTenant({ client, schema, database, tenantId }));
  }
  return results;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export function latestBackupFile(dir = BACKUP_DIR) {
  const names = readdirSync(dir).filter((name) =>
    /^lavo-state-.*\.json(?:\.enc)?$/.test(name),
  );
  if (!names.length) fail("backup", `nenhum $lavo-state-*.json(.enc) em ${dir}`);
  const files = names
    .map((name) => {
      const file = path.join(dir, name);
      return { file, mtime: statSync(file).mtimeMs };
    })
    .sort((left, right) => right.mtime - left.mtime || right.file.localeCompare(left.file));
  return files[0].file;
}

export function loadDatabaseFile(file) {
  const resolved = path.resolve(file);
  let raw = readFileSync(resolved);
  if (isEncryptedJsonBackup(raw)) {
    raw = decryptJsonBackup(raw, loadBackupKey());
  } else if (resolved.endsWith(".enc")) {
    throw new Error(`Backup cifrado inválido (cabeçalho desconhecido): ${file}`);
  }
  let database;
  try {
    database = JSON.parse(raw.toString("utf8"));
  } catch (error) {
    throw new Error(`JSON inválido em ${file}: ${error.message}`);
  }
  validateDatabase(database);
  const sourceSha256 = createHash("sha256").update(raw).digest("hex");
  return { file: resolved, database, sourceSha256 };
}

export function resolveConnectionConfig({ requireUrl = true, allowRemote = false, allowReset = false } = {}) {
  const url = process.env.LAVO_STAGE_DATABASE_URL;
  if (!url) {
    if (!requireUrl) return null;
    fail("ambiente", "LAVO_STAGE_DATABASE_URL é obrigatória");
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL === url) {
    fail("ambiente", "LAVO_STAGE_DATABASE_URL é idêntica a DATABASE_URL (produção?)");
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail("ambiente", "LAVO_STAGE_DATABASE_URL inválida");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    fail("ambiente", "a URL precisa ser postgres:// ou postgresql://");
  }
  const localHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
  const local = localHosts.has(parsed.hostname);
  if (!local && !allowRemote) {
    fail("ambiente", `host ${parsed.hostname} não é local; use --allow-remote conscientemente`);
  }
  if (allowReset && !local) fail("ambiente", "--reset-data só é permitido em host local");
  const schema = process.env.LAVO_STAGE_SCHEMA || "public";
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) fail("ambiente", "LAVO_STAGE_SCHEMA inválido");
  const databaseName = parsed.pathname.replace(/^\//, "") || "postgres";
  const ssl =
    process.env.LAVO_STAGE_SSL === "disable"
      ? false
      : local
        ? false
        : { rejectUnauthorized: false };
  return { url, schema, local, databaseName, host: parsed.hostname, port: parsed.port, ssl };
}

function parseArgs(argv) {
  const opts = {
    file: null,
    tenants: [],
    dryRun: false,
    resetData: false,
    verify: false,
    mirror: false,
    allowRemote: false,
    allowResetDb: false,
    verbose: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--file") {
      opts.file = argv[++index];
      if (!opts.file) fail("cli", "--file exige caminho");
    } else if (arg === "--tenant") {
      const tenant = argv[++index];
      if (!tenant) fail("cli", "--tenant exige id");
      opts.tenants.push(tenant);
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--reset-data") {
      opts.resetData = true;
    } else if (arg === "--verify") {
      opts.verify = true;
    } else if (arg === "--mirror") {
      opts.mirror = true;
    } else if (arg === "--allow-remote") {
      opts.allowRemote = true;
    } else if (arg === "--allow-reset-db") {
      opts.allowResetDb = true;
    } else if (arg === "--verbose") {
      opts.verbose = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Uso: node scripts/import-jsonb.mjs [--file caminho] [--tenant id]... [--dry-run] [--reset-data] [--verify] [--mirror] [--allow-remote] [--allow-reset-db] [--verbose]",
      );
      process.exit(0);
    } else {
      fail("cli", `flag desconhecida: ${arg}`);
    }
  }
  if (opts.dryRun && (opts.resetData || opts.mirror || opts.verify)) {
    fail("cli", "--dry-run não combina com --reset-data/--mirror/--verify");
  }
  if (opts.verify && (opts.resetData || opts.mirror)) {
    fail("cli", "--verify não combina com --reset-data/--mirror");
  }
  return opts;
}

function printCounts(label, counts) {
  const parts = Object.entries(counts).filter(([, count]) => count > 0);
  console.log(`${label}: ${parts.map(([table, count]) => `${table}=${count}`).join(", ") || "0 linhas"}`);
}

async function openClient(config) {
  const client = new Client({ connectionString: config.url, ssl: config.ssl });
  try {
    await client.connect();
  } catch (error) {
    console.error(`Não foi possível conectar em ${config.host}: ${error.message}`);
    process.exit(2);
  }
  return client;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const file = opts.file ? path.resolve(opts.file) : latestBackupFile();
  const { database, sourceSha256 } = loadDatabaseFile(file);
  const selected = opts.tenants.length ? opts.tenants : database.tenants.map((tenant) => tenant.id);
  for (const tenantId of selected) {
    if (!database.tenants.some((tenant) => tenant.id === tenantId)) {
      fail("cli", `tenant ${tenantId} não existe no backup`);
    }
  }

  console.log(`Backup: ${path.relative(ROOT, file) || file}`);
  console.log(`Tenants: ${selected.length} (${selected.join(", ")})`);

  if (opts.dryRun) {
    let total = {};
    for (const tenantId of selected) {
      const rows = buildRows(database, tenantId);
      const view = viewFromRows(rows);
      total = addCounts(total, countRows(rows));
      console.log(`${tenantId}: sha256=${hashTenantView(view)}`);
    }
    printCounts("Planejado", total);
    return;
  }

  const config = resolveConnectionConfig({
    allowRemote: opts.allowRemote,
    allowReset: opts.resetData,
  });
  if (opts.resetData) {
    if (!opts.allowResetDb && !/staging|test|local|dev/i.test(config.databaseName)) {
      fail(
        "ambiente",
        `--reset-data recusado no banco ${config.databaseName}; use --allow-reset-db para confirmar`,
      );
    }
    if (config.schema !== "public" && !config.schema.startsWith("lavo_")) {
      fail("ambiente", "--reset-data só em schema public ou lavo_*");
    }
  }

  const client = await openClient(config);
  try {
    const info = await client.query(
      `select current_database() as db, current_user as role,
              (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = $1 and c.relkind = 'r') as tables`,
      [config.schema],
    );
    console.log(
      `Banco: ${config.host}${config.port ? `:${config.port}` : ""}/${config.databaseName} · schema ${config.schema}` +
        ` · executor ${info.rows[0].role} · ${info.rows[0].tables} tabelas`,
    );

    if (opts.verify) {
      const results = await verifyDatabase({
        client,
        schema: config.schema,
        database,
        tenantIds: selected,
      });
      let failed = 0;
      for (const result of results) {
        const status = result.ok ? "OK" : "DIVERGE";
        console.log(
          `${status} ${result.tenantId}: origem=${result.sourceHash} banco=${result.dbHash}`,
        );
        for (const diff of result.diffs) console.log(`  - ${diff}`);
        if (!result.ok) failed += 1;
      }
      if (failed) {
        console.error(`${failed} tenant(s) com divergência. Nada foi alterado.`);
        process.exitCode = 1;
      } else {
        console.log(`Verificação OK: ${results.length}/${results.length} tenants.`);
      }
      return;
    }

    const imported = await importDatabase({
      client,
      schema: config.schema,
      database,
      tenantIds: selected,
      mirror: opts.mirror,
      reset: opts.resetData,
      sourceSha256,
    });
    printCounts("Importado", imported.counts);
    console.log(`Run: ${imported.runId} · sha256=${imported.sourceSha256}`);

    const results = await verifyDatabase({
      client,
      schema: config.schema,
      database,
      tenantIds: selected,
    });
    let failed = 0;
    for (const result of results) {
      const status = result.ok ? "OK" : "DIVERGE";
      console.log(
        `${status} ${result.tenantId}: origem=${result.sourceHash} banco=${result.dbHash}`,
      );
      for (const diff of result.diffs) console.log(`  - ${diff}`);
      if (!result.ok) failed += 1;
    }
    if (failed) {
      console.error(`${failed} tenant(s) com divergência pós-import.`);
      process.exitCode = 1;
    } else {
      console.log(`Checksum OK: ${results.length}/${results.length} tenants.`);
    }
  } finally {
    await client.end().catch(() => {});
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  main().catch((error) => {
    console.error(`ERRO: ${error.message}`);
    process.exit(1);
  });
}
