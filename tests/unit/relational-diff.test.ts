// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createSeedDatabase } from "@/server/db/seed";
import { activeTenantSlice, mergeMirrorWithDeleted } from "@/server/db/relational/slice";
import { diffTenant } from "@/server/db/relational/diff";
import { changedTenantIds, tenantSlice } from "@/server/db/relational/shadow";

const NOW = "2026-12-13T12:00:00.000Z";

function seedForFirstTenant() {
  const db = createSeedDatabase();
  const tenantId = db.tenants[0]!.id;
  return { db, tenantId };
}

describe("diff transacional", () => {
  it("não gera upsert nem remoção quando nada mudou", () => {
    const { db, tenantId } = seedForFirstTenant();
    const diff = diffTenant(db, activeTenantSlice(db), tenantId, NOW);
    expect(diff.counts).toEqual({ upserts: 0, removals: 0 });
  });

  it("atualiza só a linha alterada", () => {
    const { db, tenantId } = seedForFirstTenant();
    const after = activeTenantSlice(db);
    const customer = after.customers.find((entry) => entry.tenantId === tenantId)!;
    customer.name = "Cliente Alterado";
    customer.updatedAt = NOW;

    const diff = diffTenant(db, after, tenantId, NOW);
    expect(diff.upserts.customers).toHaveLength(1);
    expect(diff.upserts.customers[0]?.name).toBe("Cliente Alterado");
    expect(diff.removals.customers).toHaveLength(0);
    expect(diff.counts.upserts).toBe(1);
  });

  it("remoção vira soft delete e o espelho preserva a linha", () => {
    const { db, tenantId } = seedForFirstTenant();
    const customer = db.customers.find((entry) => entry.tenantId === tenantId)!;
    const working = activeTenantSlice(db);
    working.customers = working.customers.filter((entry) => entry.id !== customer.id);

    const diff = diffTenant(db, working, tenantId, NOW);
    expect(diff.removals.customers).toHaveLength(1);
    expect(diff.removals.customers[0]?.deleted_at).toBe(NOW);
    expect(diff.upserts.customers).toHaveLength(0);

    const snapshot = activeTenantSlice(working);
    const mirror = mergeMirrorWithDeleted(snapshot, db, working, diff, NOW);
    expect(mirror.customers.some((entry) => entry.id === customer.id)).toBe(true);
    expect(snapshot.customers.some((entry) => entry.id === customer.id)).toBe(false);
    const removed = mirror.customers.find((entry) => entry.id === customer.id) as
      | { deletedAt?: string }
      | undefined;
    expect(removed?.deletedAt).toBe(NOW);
  });

  it("item de orçamento removido também é soft delete e fica no espelho", () => {
    const { db, tenantId } = seedForFirstTenant();
    const quote = db.quotes.find(
      (entry) => entry.tenantId === tenantId && entry.items.length > 1,
    );
    if (!quote) throw new Error("seed sem orçamento com mais de um item");

    const removedItem = quote.items[0]!;
    const working = activeTenantSlice(db);
    const workingQuote = working.quotes.find((entry) => entry.id === quote.id)!;
    workingQuote.items = workingQuote.items.filter((entry) => entry.id !== removedItem.id);

    const diff = diffTenant(db, working, tenantId, NOW);
    expect(diff.removals.quote_items.some((row) => row.id === removedItem.id)).toBe(true);

    const mirror = mergeMirrorWithDeleted(activeTenantSlice(working), db, working, diff, NOW);
    const mirrorQuote = mirror.quotes.find((entry) => entry.id === quote.id)!;
    const deleted = mirrorQuote.items.find((entry) => entry.id === removedItem.id) as
      | { deletedAt?: string }
      | undefined;
    expect(deleted?.deletedAt).toBe(NOW);
    expect(workingQuote.items.some((entry) => entry.id === removedItem.id)).toBe(false);
  });

  it("append-only nunca recebe update nem remoção", () => {
    const { db, tenantId } = seedForFirstTenant();
    const working = activeTenantSlice(db);
    const audit = working.auditLogs.find((entry) => entry.tenantId === tenantId)!;
    audit.action = "adulterado";
    working.auditLogs = working.auditLogs.filter((entry) => entry.id !== audit.id);

    const diff = diffTenant(db, working, tenantId, NOW);
    expect(diff.upserts.audit_logs).toHaveLength(0);
    expect(diff.removals.audit_logs).toHaveLength(0);
  });

  it("vínculo contrato-equipamento removido usa a PK composta no soft delete", () => {
    const { db, tenantId } = seedForFirstTenant();
    const link = db.maintenanceContractEquipment.find((entry) => entry.tenantId === tenantId);
    if (!link) throw new Error("seed sem vínculo contrato-equipamento");

    const working = activeTenantSlice(db);
    working.maintenanceContractEquipment = working.maintenanceContractEquipment.filter(
      (entry) => !(entry.contractId === link.contractId && entry.equipmentId === link.equipmentId),
    );

    const diff = diffTenant(db, working, tenantId, NOW);
    expect(diff.removals.maintenance_contract_equipment).toHaveLength(1);
    expect(diff.removals.maintenance_contract_equipment[0]?.deleted_at).toBe(NOW);

    const mirror = mergeMirrorWithDeleted(activeTenantSlice(working), db, working, diff, NOW);
    const removed = mirror.maintenanceContractEquipment.find(
      (entry) => entry.contractId === link.contractId && entry.equipmentId === link.equipmentId,
    ) as { deletedAt?: string } | undefined;
    expect(removed?.deletedAt).toBe(NOW);
  });
});

describe("recortes e shadow", () => {
  it("activeTenantSlice remove aninhados soft-deleted", () => {
    const { db, tenantId } = seedForFirstTenant();
    const quote = db.quotes.find((entry) => entry.tenantId === tenantId && entry.items.length > 0);
    if (!quote) throw new Error("seed sem orçamento com item");
    (quote.items[0] as { deletedAt?: string }).deletedAt = NOW;
    const active = activeTenantSlice(db);
    const activeQuote = active.quotes.find((entry) => entry.id === quote.id)!;
    expect(activeQuote.items.some((entry) => entry.id === quote.items[0]!.id)).toBe(false);
  });

  it("changedTenantIds identifica apenas os tenants afetados", () => {
    const { db, tenantId } = seedForFirstTenant();
    const other = db.tenants.find((entry) => entry.id !== tenantId);
    if (!other) throw new Error("seed sem segundo tenant");

    const before = activeTenantSlice(db);
    const after = activeTenantSlice(db);
    after.customers.find((entry) => entry.tenantId === other.id)!.name = "Outro Nome";

    const changed = changedTenantIds(before, after);
    expect(changed).toEqual([other.id]);
  });

  it("tenantSlice mantém só o tenant pedido, inclusive soft-deleted", () => {
    const { db, tenantId } = seedForFirstTenant();
    const customer = db.customers.find((entry) => entry.tenantId === tenantId)!;
    customer.deletedAt = NOW;
    const slice = tenantSlice(db, tenantId);
    expect(slice.tenants.map((entry) => entry.id)).toEqual([tenantId]);
    expect(slice.customers.every((entry) => entry.tenantId === tenantId)).toBe(true);
    expect(slice.customers.some((entry) => entry.id === customer.id)).toBe(true);
  });
});
