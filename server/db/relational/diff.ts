/**
 * Diff transacional por tabela. A entrada é o espelho completo (com
 * soft-deleted) e a saída ativa do mutator; a saída é o plano de upserts
 * (INSERT ... ON CONFLICT DO UPDATE) e remoções (soft delete).
 *
 * Regras:
 * - append-only (audit_logs, work_order_stage_history, stock_movements) nunca
 *   recebe UPDATE/DELETE; só INSERT de ids novos.
 * - linha que sumiu do domínio vira `deleted_at`, nunca DELETE.
 * - `tenants` é update-only (INSERT é exclusivo de app_signup).
 */
import type { DatabaseShape } from "@/domain/entities";
import {
  TABLE_ORDER,
  TABLE_SPECS,
  buildTenantRows,
  rowKey,
  stableStringify,
  type Row,
  type TableName,
} from "@/server/db/relational/rows";

export interface TenantDiff {
  upserts: Record<TableName, Row[]>;
  removals: Record<TableName, Row[]>;
  counts: { upserts: number; removals: number };
}

function emptyPlan() {
  return Object.fromEntries(TABLE_ORDER.map((table) => [table, [] as Row[]])) as Record<
    TableName,
    Row[]
  >;
}

function mapByKey(table: TableName, rows: Row[]): Map<string, Row> {
  return new Map(rows.map((row) => [rowKey(table, row), row]));
}

export function diffTenant(
  beforeFull: DatabaseShape,
  afterActive: DatabaseShape,
  tenantId: string,
  nowIso: string,
): TenantDiff {
  const before = buildTenantRows(beforeFull, tenantId);
  const after = buildTenantRows(afterActive, tenantId);
  const upserts = emptyPlan();
  const removals = emptyPlan();
  let upsertCount = 0;
  let removalCount = 0;

  for (const table of TABLE_ORDER) {
    const spec = TABLE_SPECS[table];
    const beforeMap = mapByKey(table, before[table]);
    const afterMap = mapByKey(table, after[table]);

    for (const [key, row] of afterMap) {
      const previous = beforeMap.get(key);
      if (!previous || stableStringify(previous) !== stableStringify(row)) {
        // Append-only: se já existe, o banco é dono da linha. Nunca reescreve.
        if (spec.appendOnly && previous) continue;
        upserts[table].push(row);
        upsertCount += 1;
      }
    }

    if (spec.appendOnly) continue;
    if (!spec.columns.includes("deleted_at")) continue;

    for (const [key, row] of beforeMap) {
      if (afterMap.has(key)) continue;
      if (row.deleted_at != null && row.deleted_at !== "") continue;
      const removed: Row = { ...row, deleted_at: nowIso };
      if (spec.columns.includes("updated_at")) removed.updated_at = nowIso;
      removals[table].push(removed);
      removalCount += 1;
    }
  }

  return { upserts, removals, counts: { upserts: upsertCount, removals: removalCount } };
}

/** Compara duas visões do MESMO tenant (linhas derivadas, não JSON cru). */
export function compareTenantRows(
  expected: DatabaseShape,
  actual: DatabaseShape,
  tenantId: string,
  limit = 40,
): string[] {
  const problems: string[] = [];
  const left = buildTenantRows(expected, tenantId);
  const right = buildTenantRows(actual, tenantId);

  for (const table of TABLE_ORDER) {
    if (problems.length >= limit) break;
    const leftMap = mapByKey(table, left[table]);
    const rightMap = mapByKey(table, right[table]);

    for (const key of new Set([...leftMap.keys(), ...rightMap.keys()])) {
      if (problems.length >= limit) break;
      const a = leftMap.get(key);
      const b = rightMap.get(key);
      if (!a) {
        problems.push(`${table}[${key}]: ausente na origem`);
        continue;
      }
      if (!b) {
        problems.push(`${table}[${key}]: ausente no banco`);
        continue;
      }
      if (stableStringify(a) === stableStringify(b)) continue;

      const fields: string[] = [];
      for (const column of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (stableStringify(a[column]) !== stableStringify(b[column])) fields.push(column);
      }
      problems.push(`${table}[${key}]: campos ${fields.join(", ")}`);
    }
  }

  return problems;
}
