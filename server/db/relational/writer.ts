import "server-only";
import type { PoolClient } from "pg";
import type { DatabaseShape } from "@/domain/entities";
import { normalizeDb } from "@/server/db/normalize";
import {
  TABLE_ORDER,
  TABLE_SPECS,
  type Row,
  type TableName,
} from "@/server/db/relational/rows";
import { activeTenantSlice, mergeMirrorWithDeleted } from "@/server/db/relational/slice";
import { compareTenantRows, diffTenant, type TenantDiff } from "@/server/db/relational/diff";
import {
  relationalConfig,
  setTenantContext,
  withTenant,
} from "@/server/db/relational/client";

export class TenantSnapshotError extends Error {
  readonly code: "tenant_missing" | "snapshot_invalid";

  constructor(code: "tenant_missing" | "snapshot_invalid", message: string) {
    super(message);
    this.name = "TenantSnapshotError";
    this.code = code;
  }
}

function ident(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function qualified(schema: string, object: string): string {
  return `${ident(schema)}.${ident(object)}`;
}

function parseJson<T>(value: unknown, label: string): T {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      throw new TenantSnapshotError("snapshot_invalid", `${label}: JSON inválido`);
    }
  }
  if (value && typeof value === "object") return value as T;
  throw new TenantSnapshotError("snapshot_invalid", `${label}: JSON ausente`);
}

function assertSnapshot(db: DatabaseShape, label: string, tenantId?: string): DatabaseShape {
  if (!db || !Array.isArray(db.tenants) || !Array.isArray(db.customers)) {
    throw new TenantSnapshotError("snapshot_invalid", `${label}: formato inesperado`);
  }
  if (db.tenants.length !== 1) {
    throw new TenantSnapshotError(
      "tenant_missing",
      `${label}: esperado 1 tenant, recebido ${db.tenants.length}`,
    );
  }
  if (tenantId && db.tenants[0]?.id !== tenantId) {
    throw new TenantSnapshotError("tenant_missing", `${label}: tenant inesperado`);
  }
  return normalizeDb(db);
}

export async function readTenantSnapshot(
  client: PoolClient,
  tenantId?: string,
): Promise<DatabaseShape> {
  const { schema } = relationalConfig();
  const result = await client.query<{ data: unknown }>(
    `select ${qualified(schema, "app_tenant_snapshot")}() as data`,
  );
  const db = parseJson<DatabaseShape>(result.rows[0]?.data, "app_tenant_snapshot");
  return assertSnapshot(db, "app_tenant_snapshot", tenantId);
}

export async function readTenantMirror(
  client: PoolClient,
  tenantId: string,
): Promise<DatabaseShape | null> {
  const { schema } = relationalConfig();
  const result = await client.query<{ data: unknown }>(
    `select data from ${qualified(schema, "lavo_state_tenant")} where tenant_id = $1`,
    [tenantId],
  );
  if (!result.rows[0]) return null;
  const db = parseJson<DatabaseShape>(result.rows[0].data, "lavo_state_tenant");
  return assertSnapshot(db, "lavo_state_tenant", tenantId);
}

export async function writeTenantMirror(
  client: PoolClient,
  tenantId: string,
  db: DatabaseShape,
): Promise<void> {
  const { schema } = relationalConfig();
  await client.query(
    `insert into ${qualified(schema, "lavo_state_tenant")} (tenant_id, data, updated_at)
     values ($1, $2::jsonb, now())
     on conflict (tenant_id) do update
     set data = excluded.data, updated_at = now()`,
    [tenantId, JSON.stringify(db)],
  );
}

// ---------------------------------------------------------------------------
// SQL de linha
// ---------------------------------------------------------------------------

function columnValue(spec: (typeof TABLE_SPECS)[TableName], column: string, value: unknown) {
  if (spec.jsonColumns?.includes(column)) {
    return value == null ? null : JSON.stringify(value);
  }
  return value;
}

function placeholders(schema: string, table: TableName): string {
  const spec = TABLE_SPECS[table];
  return spec.columns
    .map((column, index) => {
      const cast = spec.arrayCasts?.[column] ?? (spec.jsonColumns?.includes(column) ? "jsonb" : null);
      return `$${index + 1}${cast ? `::${cast}` : ""}`;
    })
    .join(", ");
}

function insertSql(schema: string, table: TableName): string {
  const spec = TABLE_SPECS[table];
  const target = qualified(schema, spec.table);
  const columns = spec.columns.map(ident).join(", ");
  const conflict = spec.conflict.map(ident).join(", ");
  const base = `insert into ${target} (${columns}) values (${placeholders(schema, table)})`;
  if (spec.appendOnly) return `${base} on conflict (${conflict}) do nothing`;

  const updates = spec.columns
    .filter((column) => !spec.conflict.includes(column))
    .map((column) => `${ident(column)} = excluded.${ident(column)}`)
    .join(", ");
  if (!updates) return `${base} on conflict (${conflict}) do nothing`;

  const current = spec.columns.map((column) => `${ident(spec.table)}.${ident(column)}`).join(", ");
  const excluded = spec.columns.map((column) => `excluded.${ident(column)}`).join(", ");
  return `${base} on conflict (${conflict}) do update set ${updates}
          where (${current}) is distinct from (${excluded})`;
}

function updateSql(schema: string, table: TableName): string {
  const spec = TABLE_SPECS[table];
  const sets = spec.columns
    .filter((column) => !spec.conflict.includes(column))
    .map((column, index) => `${ident(column)} = $${index + 1}`)
    .join(", ");
  const where = spec.conflict
    .map((column, index) => `${ident(column)} = $${spec.columns.length - spec.conflict.length + index + 1}`)
    .join(" and ");
  return `update ${qualified(schema, spec.table)} set ${sets} where ${where}`;
}

function softDeleteSql(schema: string, table: TableName): string {
  const spec = TABLE_SPECS[table];
  const sets = spec.columns.includes("updated_at")
    ? "deleted_at = $1, updated_at = $1"
    : "deleted_at = $1";
  const where = ["tenant_id = $2", ...spec.conflict.map((column, index) => `${ident(column)} = $${index + 3}`)];
  return `update ${qualified(schema, spec.table)} set ${sets} where ${where.join(" and ")}`;
}

const insertCache = new Map<string, string>();
const updateCache = new Map<string, string>();
const deleteCache = new Map<string, string>();

function cached(cache: Map<string, string>, schema: string, table: TableName, build: () => string) {
  const key = `${schema}.${table}`;
  let sql = cache.get(key);
  if (!sql) {
    sql = build();
    cache.set(key, sql);
  }
  return sql;
}

export async function upsertTenantRow(
  client: PoolClient,
  table: TableName,
  row: Row,
): Promise<void> {
  const { schema } = relationalConfig();
  const spec = TABLE_SPECS[table];
  const values = spec.columns.map((column) => columnValue(spec, column, row[column]));

  if (spec.updateOnly) {
    const keys = spec.conflict.map((column) => row[column]);
    const result = await client.query(
      cached(updateCache, schema, table, () => updateSql(schema, table)),
      [...values.filter((_, index) => !spec.conflict.includes(spec.columns[index]!)), ...keys],
    );
    if (result.rowCount === 0) {
      throw new Error(`${spec.table}: UPDATE não encontrou a linha (tenant inexistente ou RLS).`);
    }
    return;
  }

  await client.query(
    cached(insertCache, schema, table, () => insertSql(schema, table)),
    values,
  );
}

export async function softDeleteTenantRow(
  client: PoolClient,
  table: TableName,
  row: Row,
): Promise<void> {
  const { schema } = relationalConfig();
  const spec = TABLE_SPECS[table];
  const deletedAt = row.deleted_at;
  if (typeof deletedAt !== "string" || deletedAt === "") {
    throw new Error(`${table}: remoção sem deleted_at`);
  }
  const keys = spec.conflict.map((column) => row[column]);
  const tenantId = row.tenant_id;
  await client.query(
    cached(deleteCache, schema, table, () => softDeleteSql(schema, table)),
    [deletedAt, tenantId, ...keys],
  );
}

export async function applyTenantDiff(
  client: PoolClient,
  tenantId: string,
  diff: TenantDiff,
): Promise<void> {
  const assertRowTenant = (table: TableName, row: Row) => {
    if (table === "tenants") {
      if (row.id !== tenantId) throw new Error(`${table}: linha de outro tenant no diff`);
      return;
    }
    if (row.tenant_id !== tenantId) throw new Error(`${table}: linha de outro tenant no diff`);
  };

  for (const table of TABLE_ORDER) {
    for (const row of diff.upserts[table]) {
      assertRowTenant(table, row);
      await upsertTenantRow(client, table, row);
    }
  }
  // Filhas antes dos pais; não há FK que impeça soft delete, mas a ordem
  // mantém o diff previsível em auditoria.
  for (const table of [...TABLE_ORDER].reverse()) {
    for (const row of diff.removals[table]) {
      assertRowTenant(table, row);
      await softDeleteTenantRow(client, table, row);
    }
  }
}

// ---------------------------------------------------------------------------
// Leitura e mutação com contexto de tenant
// ---------------------------------------------------------------------------

export async function readTenantState(tenantId: string): Promise<DatabaseShape> {
  if (process.env.LAVO_DB_TRACE === "1") console.log("[db-trace] relational");
  return withTenant(tenantId, async (client) => readTenantSnapshot(client, tenantId));
}

export async function mutateTenantState<T>(
  tenantId: string,
  mutator: (db: DatabaseShape) => T | Promise<T>,
): Promise<T> {
  const { flags } = relationalConfig();

  return withTenant(tenantId, async (client) => {
    // Serializa mutações do MESMO tenant sem travar os demais. O lock morre no
    // commit; hashtext é estável dentro do processo e do banco.
    await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [tenantId]);

    const mirror = await readTenantMirror(client, tenantId);
    const beforeFull = mirror ?? (await readTenantSnapshot(client, tenantId));
    const working = activeTenantSlice(beforeFull);

    const result = await mutator(working);
    const nowIso = new Date().toISOString();
    const diff = diffTenant(beforeFull, working, tenantId, nowIso);
    await applyTenantDiff(client, tenantId, diff);

    // Relê o snapshot: o trigger de updated_at pode ter normalizado valores e
    // o espelho precisa refletir exatamente o que foi commitado.
    const after = await readTenantSnapshot(client, tenantId);
    const mirrorNext = mergeMirrorWithDeleted(after, beforeFull, working, diff, nowIso);
    await writeTenantMirror(client, tenantId, mirrorNext);

    if (flags.verify) {
      const problems = compareTenantRows(activeTenantSlice(working), after, tenantId);
      if (problems.length > 0) {
        throw new Error(
          `Verificação relacional falhou (${problems.length} divergência(s)): ${problems.join("; ")}`,
        );
      }
    }

    return result;
  });
}

export async function tenantExists(client: PoolClient, tenantId: string): Promise<boolean> {
  const { schema } = relationalConfig();
  const result = await client.query(
    `select 1 from ${qualified(schema, "tenants")} where id = $1 limit 1`,
    [tenantId],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Espelho em modo shadow: aplica o diff de UM tenant dentro de um SAVEPOINT.
 * Quem chama decide se o erro derruba a transação (strict) ou só é logado.
 */
export async function shadowApplyTenant(
  client: PoolClient,
  tenantId: string,
  beforeFull: DatabaseShape,
  afterFull: DatabaseShape,
  nowIso: string,
): Promise<{ upserts: number; removals: number; skipped: boolean }> {
  await setTenantContext(client, tenantId);
  if (!(await tenantExists(client, tenantId))) {
    return { upserts: 0, removals: 0, skipped: true };
  }

  await client.query("savepoint lavo_relational_shadow");
  try {
    const active = activeTenantSlice(afterFull);
    const diff = diffTenant(beforeFull, active, tenantId, nowIso);
    await applyTenantDiff(client, tenantId, diff);
    const after = await readTenantSnapshot(client, tenantId);
    const mirrorNext = mergeMirrorWithDeleted(after, beforeFull, afterFull, diff, nowIso);
    await writeTenantMirror(client, tenantId, mirrorNext);
    await client.query("release savepoint lavo_relational_shadow");
    return { ...diff.counts, skipped: false };
  } catch (error) {
    await client.query("rollback to savepoint lavo_relational_shadow").catch(() => undefined);
    await client.query("release savepoint lavo_relational_shadow").catch(() => undefined);
    throw error;
  }
}
