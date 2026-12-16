/**
 * Recortes do DatabaseShape usados pelo store relacional:
 *
 * - `activeTenantSlice`: o que o domínio enxerga (sem soft-deleted), inclusive
 *   itens aninhados. É a entrada do mutator.
 * - `mergeMirrorWithDeleted`: reconstrói o slice COMPLETO para o espelho,
 *   preservando linhas soft-deleted que o snapshot filtra. O espelho é o
 *   artefato de rollback; a fonte de leitura continua sendo o snapshot.
 */
import type {
  DatabaseShape,
  Quote,
  QuoteItem,
  Subscription,
  WorkOrder,
  WorkOrderItem,
} from "@/domain/entities";
import type { TableName } from "@/server/db/relational/rows";
import type { TenantDiff } from "@/server/db/relational/diff";

export const COLLECTION_KEYS = [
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
] as const satisfies readonly (keyof DatabaseShape)[];

export type CollectionKey = (typeof COLLECTION_KEYS)[number];

/** Tabelas que correspondem a uma coleção de primeiro nível. */
export const TABLE_COLLECTION: Partial<Record<TableName, CollectionKey>> = {
  tenants: "tenants",
  users: "users",
  customers: "customers",
  sites: "sites",
  equipment: "equipment",
  service_catalog: "catalog",
  maintenance_contracts: "maintenanceContracts",
  maintenance_contract_equipment: "maintenanceContractEquipment",
  quotes: "quotes",
  work_orders: "workOrders",
  subscriptions: "subscriptions",
  photos: "photos",
  payments: "payments",
  appointments: "appointments",
  maintenance_visits: "maintenanceVisits",
  contract_invoices: "contractInvoices",
  stock_items: "stockItems",
  stock_movements: "stockMovements",
  expenses: "expenses",
  audit_logs: "auditLogs",
};

type Entity = Record<string, unknown>;
type Deletable = { deletedAt?: string | null };

function deletedAtOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const deletedAt = (value as Deletable).deletedAt;
  return typeof deletedAt === "string" && deletedAt !== "" ? deletedAt : null;
}

function isDeleted(value: unknown): boolean {
  return deletedAtOf(value) !== null;
}

function readCollection(db: DatabaseShape, key: CollectionKey): Entity[] {
  return (db[key] as unknown as Entity[] | undefined) ?? [];
}

function writeCollection(db: DatabaseShape, key: CollectionKey, rows: Entity[]) {
  (db as unknown as Record<string, Entity[]>)[key] = rows;
}

/**
 * Remove soft-deleted de todas as coleções e dos arrays aninhados que o
 * domínio lê como lista (itens de orçamento/OS e faturas da assinatura).
 * Não altera o objeto original.
 */
export function activeTenantSlice(db: DatabaseShape): DatabaseShape {
  const next = structuredClone(db);

  for (const key of COLLECTION_KEYS) {
    writeCollection(
      next,
      key,
      readCollection(next, key).filter((entry) => !isDeleted(entry)),
    );
  }

  for (const quote of next.quotes as Array<Quote & Deletable>) {
    quote.items = (quote.items ?? []).filter((item) => !isDeleted(item));
  }
  for (const order of next.workOrders as Array<WorkOrder & Deletable>) {
    order.items = (order.items ?? []).filter((item) => !isDeleted(item));
  }
  for (const subscription of next.subscriptions as Array<Subscription & Deletable>) {
    subscription.invoices = (subscription.invoices ?? []).filter((entry) => !isDeleted(entry));
  }

  return next;
}

function entityId(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const id = (value as { id?: unknown }).id;
  return typeof id === "string" && id !== "" ? id : null;
}

function addUnique(target: Entity[], candidates: Entity[]) {
  const seen = new Set(target.map(entityId).filter((id): id is string => id !== null));
  for (const entry of candidates) {
    const id = entityId(entry);
    if (!id || seen.has(id)) continue;
    target.push(entry);
    seen.add(id);
  }
}

function findById(list: Entity[], id: string): Entity | undefined {
  return list.find((entry) => entityId(entry) === id);
}

function entityKeyForTable(table: TableName, entry: Entity): string | null {
  if (table === "maintenance_contract_equipment") {
    const contractId = entry.contractId;
    const equipmentId = entry.equipmentId;
    if (typeof contractId !== "string" || typeof equipmentId !== "string") return null;
    return `${contractId}|${equipmentId}`;
  }
  return entityId(entry);
}

function rowKeyForTable(table: TableName, row: Record<string, unknown>): string | null {
  if (table === "maintenance_contract_equipment") {
    const contractId = row.contract_id;
    const equipmentId = row.equipment_id;
    if (typeof contractId !== "string" || typeof equipmentId !== "string") return null;
    return `${contractId}|${equipmentId}`;
  }
  const id = row.id;
  return typeof id === "string" && id !== "" ? id : null;
}

function findEntityByKey(list: Entity[], table: TableName, key: string): Entity | undefined {
  return list.find((entry) => entityKeyForTable(table, entry) === key);
}

function deletedById(list: Entity[]): Entity[] {
  return list.filter((entry) => isDeleted(entry));
}

function removalIds(diff: TenantDiff, table: TableName): string[] {
  return (diff.removals[table] ?? [])
    .map((row) => String(row.id ?? ""))
    .filter((id) => id !== "");
}

function removalKeys(diff: TenantDiff, table: TableName): string[] {
  return (diff.removals[table] ?? [])
    .map((row) => rowKeyForTable(table, row))
    .filter((key): key is string => key !== null);
}

function markDeleted(entity: Entity, deletedAt: string): Entity {
  const copy = { ...structuredClone(entity), deletedAt };
  if ("updatedAt" in copy) copy.updatedAt = deletedAt;
  return copy;
}

/**
 * Reconstrói o espelho completo do tenant.
 *
 * @param snapshot    leitura autoritativa pós-escrita (só ativos, com
 *                    `updated_at` já normalizado pelos triggers)
 * @param previousFull último espelho (inclui soft-deleted)
 * @param candidate   saída do mutator (pode já conter deletedAt definido)
 * @param diff        plano aplicado (traz as remoções que o domínio fez
 *                    removendo o item do array)
 */
export function mergeMirrorWithDeleted(
  snapshot: DatabaseShape,
  previousFull: DatabaseShape,
  candidate: DatabaseShape,
  diff: TenantDiff,
  nowIso: string,
): DatabaseShape {
  const next = structuredClone(snapshot);

  for (const [table, collectionKey] of Object.entries(TABLE_COLLECTION) as Array<
    [TableName, CollectionKey]
  >) {
    if (collectionKey === "tenants") continue;
    if (table === "quote_items" || table === "work_order_items" || table === "subscription_invoices") {
      continue;
    }

    const current = readCollection(next, collectionKey);
    const present = new Set(
      current
        .map((entry) => entityKeyForTable(table, entry))
        .filter((key): key is string => key !== null),
    );
    const include: Entity[] = [
      ...deletedById(readCollection(candidate, collectionKey)),
      ...deletedById(readCollection(previousFull, collectionKey)),
    ];

    for (const key of removalKeys(diff, table)) {
      const source =
        findEntityByKey(readCollection(candidate, collectionKey), table, key) ??
        findEntityByKey(readCollection(previousFull, collectionKey), table, key);
      if (source) include.push(markDeleted(source, nowIso));
    }

    for (const entry of include) {
      const key = entityKeyForTable(table, entry);
      if (!key || present.has(key)) continue;
      current.push(entry);
      present.add(key);
    }
    writeCollection(next, collectionKey, current);
  }

  // Itens aninhados: orçamento, OS e faturas da assinatura.
  for (const quote of next.quotes as Array<Quote & Deletable>) {
    const previousQuote = findById(readCollection(previousFull, "quotes"), quote.id);
    const candidateQuote = findById(readCollection(candidate, "quotes"), quote.id);
    const deleted: Entity[] = [
      ...deletedById((candidateQuote?.items as Entity[] | undefined) ?? []),
      ...deletedById((previousQuote?.items as Entity[] | undefined) ?? []),
    ];
    const previousItems = (previousQuote?.items as QuoteItem[] | undefined) ?? [];
    const candidateItems = (candidateQuote?.items as QuoteItem[] | undefined) ?? [];
    for (const id of removalIds(diff, "quote_items")) {
      const source = candidateItems.find((entry) => entry.id === id) ?? previousItems.find((entry) => entry.id === id);
      if (source) deleted.push(markDeleted(source as unknown as Entity, nowIso));
    }
    quote.items = [...(quote.items ?? [])] as QuoteItem[];
    addUnique(quote.items as unknown as Entity[], deleted);
  }

  for (const order of next.workOrders as Array<WorkOrder & Deletable>) {
    const previousOrder = findById(readCollection(previousFull, "workOrders"), order.id);
    const candidateOrder = findById(readCollection(candidate, "workOrders"), order.id);
    const deleted: Entity[] = [
      ...deletedById((candidateOrder?.items as Entity[] | undefined) ?? []),
      ...deletedById((previousOrder?.items as Entity[] | undefined) ?? []),
    ];
    const previousItems = (previousOrder?.items as WorkOrderItem[] | undefined) ?? [];
    const candidateItems = (candidateOrder?.items as WorkOrderItem[] | undefined) ?? [];
    for (const id of removalIds(diff, "work_order_items")) {
      const source = candidateItems.find((entry) => entry.id === id) ?? previousItems.find((entry) => entry.id === id);
      if (source) deleted.push(markDeleted(source as unknown as Entity, nowIso));
    }
    order.items = [...(order.items ?? [])] as WorkOrderItem[];
    addUnique(order.items as unknown as Entity[], deleted);
  }

  for (const subscription of next.subscriptions as Array<Subscription & Deletable>) {
    const previous = findById(readCollection(previousFull, "subscriptions"), subscription.id);
    const candidateSub = findById(readCollection(candidate, "subscriptions"), subscription.id);
    const deleted: Entity[] = [
      ...deletedById((candidateSub?.invoices as Entity[] | undefined) ?? []),
      ...deletedById((previous?.invoices as Entity[] | undefined) ?? []),
    ];
    const previousInvoices = (previous?.invoices as Subscription["invoices"] | undefined) ?? [];
    const candidateInvoices = (candidateSub?.invoices as Subscription["invoices"] | undefined) ?? [];
    for (const id of removalIds(diff, "subscription_invoices")) {
      const source =
        candidateInvoices.find((entry) => entry.id === id) ?? previousInvoices.find((entry) => entry.id === id);
      if (source) deleted.push(markDeleted(source as unknown as Entity, nowIso));
    }
    subscription.invoices = [...(subscription.invoices ?? [])];
    addUnique(subscription.invoices as unknown as Entity[], deleted);
  }

  return next;
}
