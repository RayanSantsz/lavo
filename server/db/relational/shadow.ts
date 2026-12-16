/**
 * Utilidades do modo shadow (provider `postgres` + LAVO_RELATIONAL_SHADOW=1).
 *
 * O documento global continua sendo a fonte de verdade. Para cada tenant
 * afetado pela mutação, o mesmo diff do store relacional é aplicado dentro de
 * um SAVEPOINT. Nada aqui é usado no modo canônico.
 */
import type { DatabaseShape } from "@/domain/entities";
import { COLLECTION_KEYS, type CollectionKey } from "@/server/db/relational/slice";
import { stableStringify } from "@/server/db/relational/rows";

type Entity = Record<string, unknown>;

function read(db: DatabaseShape, key: CollectionKey): Entity[] {
  return (db[key] as unknown as Entity[] | undefined) ?? [];
}

function entityKey(collection: CollectionKey, entry: Entity): string | null {
  if (collection === "maintenanceContractEquipment") {
    const contract = entry.contractId;
    const equipment = entry.equipmentId;
    if (typeof contract !== "string" || typeof equipment !== "string") return null;
    return `${contract}|${equipment}`;
  }
  const id = entry.id;
  return typeof id === "string" && id !== "" ? id : null;
}

function tenantOf(collection: CollectionKey, entry: Entity): string | null {
  if (collection === "tenants") {
    const id = entry.id;
    return typeof id === "string" && id !== "" ? id : null;
  }
  const tenantId = entry.tenantId;
  return typeof tenantId === "string" && tenantId !== "" ? tenantId : null;
}

/**
 * IDs de tenants cujo slice mudou. Uma OS/orçamento é comparado como um todo:
 * mudança em item, histórico ou array aninhado aparece no JSON do pai.
 */
export function changedTenantIds(before: DatabaseShape, after: DatabaseShape): string[] {
  const changed = new Set<string>();

  for (const collection of COLLECTION_KEYS) {
    const beforeMap = new Map<string, Entity>();
    const afterMap = new Map<string, Entity>();
    for (const entry of read(before, collection)) {
      const key = entityKey(collection, entry);
      if (key) beforeMap.set(key, entry);
    }
    for (const entry of read(after, collection)) {
      const key = entityKey(collection, entry);
      if (key) afterMap.set(key, entry);
    }

    for (const [key, entry] of afterMap) {
      const previous = beforeMap.get(key);
      if (previous && stableStringify(previous) === stableStringify(entry)) continue;
      const tenantId = tenantOf(collection, entry);
      if (tenantId) changed.add(tenantId);
    }
    for (const [key, entry] of beforeMap) {
      if (afterMap.has(key)) continue;
      const tenantId = tenantOf(collection, entry);
      if (tenantId) changed.add(tenantId);
    }
  }

  return [...changed].sort();
}

/** Recorte de UM tenant no formato DatabaseShape (inclui soft-deleted). */
export function tenantSlice(db: DatabaseShape, tenantId: string): DatabaseShape {
  const tenants = db.tenants.filter((entry) => entry.id === tenantId);
  const slice = {
    version: db.version,
    seededAt: db.seededAt,
    tenants,
  } as DatabaseShape;

  for (const key of COLLECTION_KEYS) {
    if (key === "tenants") continue;
    (slice as unknown as Record<string, Entity[]>)[key] = read(db, key).filter(
      (entry) => tenantOf(key, entry) === tenantId,
    );
  }
  return slice;
}
