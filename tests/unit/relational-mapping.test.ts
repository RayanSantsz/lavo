// @vitest-environment node
/**
 * Paridade entre o mapeador do store (TS) e o do importador (MJS).
 * Se os dois divergirem, o diff gravaria uma linha diferente da que o import
 * validou por checksum.
 */
import { describe, expect, it } from "vitest";
import { createSeedDatabase } from "@/server/db/seed";
import {
  TABLE_ORDER,
  buildTenantRows,
  mapAuditLogRow,
  stableStringify,
  type Row,
  type TableName,
} from "@/server/db/relational/rows";
import type { AuditLog } from "@/domain/entities";

interface ImporterModule {
  buildRows: (db: unknown, tenantId: string) => Record<string, Row[]>;
}

async function loadImporter(): Promise<ImporterModule> {
  const url = new URL("../../scripts/import-jsonb.mjs", import.meta.url).href;
  return (await import(/* @vite-ignore */ url)) as ImporterModule;
}

describe("paridade com o importador", () => {
  it("produz exatamente as mesmas linhas para os tenants do seed", async () => {
    const importer = await loadImporter();
    const db = createSeedDatabase();
    expect(db.tenants.length).toBeGreaterThan(0);

    for (const tenant of db.tenants) {
      const fromStore = buildTenantRows(db, tenant.id);
      const fromImporter = importer.buildRows(db, tenant.id);

      for (const table of TABLE_ORDER as readonly TableName[]) {
        const left = stableStringify(fromStore[table]);
        const right = stableStringify(fromImporter[table] ?? []);
        if (left !== right) {
          throw new Error(
            `divergência em ${table} (tenant ${tenant.id}): ${left.slice(0, 180)} × ${right.slice(0, 180)}`,
          );
        }
        expect(fromStore[table].length).toBe((fromImporter[table] ?? []).length);
      }
    }
  });

  it("declara todas as tabelas do importador no mesmo conjunto", async () => {
    const importer = await loadImporter();
    const db = createSeedDatabase();
    const rows = importer.buildRows(db, db.tenants[0]!.id);
    expect(Object.keys(rows).sort()).toEqual([...TABLE_ORDER].sort());
  });

  it("respeita actorType explícito do snapshot e normaliza JSON como o JSONB", () => {
    const base = {
      id: "aud_1",
      tenantId: "tnt_1",
      actorId: "public",
      action: "quote.approved",
      entity: "Quote",
      entityId: "qte_1",
      before: null,
      after: { status: "aprovado", approver: undefined },
      createdAt: "2026-12-13T12:00:00.000Z",
    } as unknown as AuditLog;

    const inferred = mapAuditLogRow(base);
    expect(inferred.actor_type).toBe("public");
    expect(inferred.actor_id).toBeNull();
    expect(inferred.after).toEqual({ status: "aprovado" });

    const explicit = mapAuditLogRow({
      ...base,
      actorId: null,
      actorType: "public",
    } as unknown as AuditLog);
    expect(explicit.actor_type).toBe("public");
    expect(explicit.actor_id).toBeNull();

    const system = mapAuditLogRow({
      ...base,
      actorId: null,
      actorType: "system",
    } as unknown as AuditLog);
    expect(system.actor_type).toBe("system");
  });
});
